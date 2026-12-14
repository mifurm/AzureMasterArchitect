use crate::{
    auth::{Auth, Identity},
    env_value, iso_timestamp,
};
use axum::{
    extract::{
        rejection::{JsonRejection, QueryRejection},
        DefaultBodyLimit, FromRequest, Path, Query, Request, State,
    },
    http::{header, HeaderValue, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
    Extension, Json, Router,
};
use deadpool_postgres::{Manager, Object, Pool, PoolError, Runtime};
use northstar_domain::{
    audit::Integrity,
    resources::Assertion,
    scenarios::Catalogue,
    simulation::{
        FactReview, FallbackAction, RecordField, RecordReview, Role, Session, SessionSummary,
        SimulationError, Timeline,
    },
};
use northstar_store::{
    recordings::{RecordingError, RecordingStore, Summary as RecordingSummary, CHUNK_LIMIT},
    Activity, SessionStore, StoreError,
};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{error::Error, os::unix::fs::PermissionsExt, path::PathBuf, sync::Arc, time::Duration};
use tokio::sync::OnceCell;
use tokio_postgres::NoTls;
use tower_http::set_header::SetResponseHeaderLayer;
use uuid::Uuid;

#[derive(Debug)]
pub struct ApiError {
    status: StatusCode,
    message: String,
}

impl ApiError {
    pub fn new(status: StatusCode, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }

    fn invalid(message: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, message)
    }

    fn unavailable() -> Self {
        Self::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "Session storage is unavailable.",
        )
    }

    fn database(error: &tokio_postgres::Error) -> Self {
        let code = error.code().map(|code| code.code());
        eprintln!(
            "Scripted session database operation failed (SQLSTATE: {}).",
            code.unwrap_or("unavailable")
        );
        if error.is_closed()
            || error
                .source()
                .is_some_and(|source| source.is::<std::io::Error>())
            || code.is_some_and(|code| {
                code.starts_with("08") || matches!(code, "53300" | "57P01" | "57P02" | "57P03")
            })
        {
            return Self::unavailable();
        }
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Session storage operation failed.",
        )
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let mut response = (self.status, Json(json!({ "error": self.message }))).into_response();
        if self.status == StatusCode::UNAUTHORIZED {
            response
                .headers_mut()
                .insert(header::WWW_AUTHENTICATE, HeaderValue::from_static("Bearer"));
        }
        response
    }
}

impl From<StoreError> for ApiError {
    fn from(error: StoreError) -> Self {
        match error {
            StoreError::NotFound => Self::new(StatusCode::NOT_FOUND, error.to_string()),
            StoreError::Simulation(SimulationError::Decision { status, message }) => {
                let status =
                    StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
                if status.is_server_error() {
                    eprintln!("Scripted session decision failed internally: {message}");
                    Self::new(status, "Could not apply the scripted session decision.")
                } else {
                    Self::new(status, message)
                }
            }
            StoreError::Simulation(
                error @ (SimulationError::Paused
                | SimulationError::WrongScenario
                | SimulationError::Completed),
            ) => Self::invalid(error.to_string()),
            StoreError::Database(error) => Self::database(&error),
            StoreError::Recording(error) => match error {
                RecordingError::NotFound => Self::new(StatusCode::NOT_FOUND, error.to_string()),
                RecordingError::ContentType
                | RecordingError::ChunkSize
                | RecordingError::Sequence => Self::invalid(error.to_string()),
                RecordingError::RetryConflict | RecordingError::Completed | RecordingError::Gap => {
                    Self::new(StatusCode::CONFLICT, error.to_string())
                }
                RecordingError::Size => Self::new(StatusCode::PAYLOAD_TOO_LARGE, error.to_string()),
                RecordingError::Metadata => {
                    eprintln!("Scripted session recording metadata does not match stored chunks or identity.");
                    Self::new(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "Could not read the scripted recording.",
                    )
                }
            },
            other => {
                let category = match other {
                    StoreError::Json(_) => "invalid session JSON",
                    StoreError::ChangedHistory => "changed session history",
                    StoreError::UnmatchedCount => "audit chain count mismatch",
                    StoreError::CountOutOfRange => "audit chain count overflow",
                    StoreError::NotInitialized => "missing storage schema",
                    StoreError::Simulation(_) => "invalid scenario data",
                    _ => "unknown store invariant",
                };
                eprintln!("Scripted session storage invariant failed: {category}.");
                Self::new(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Could not read or update the scripted session.",
                )
            }
        }
    }
}

struct Input<T>(T);

impl<S: Send + Sync, T: DeserializeOwned> FromRequest<S> for Input<T> {
    type Rejection = ApiError;

    async fn from_request(request: Request, state: &S) -> Result<Self, Self::Rejection> {
        match Json::<T>::from_request(request, state).await {
            Ok(Json(value)) => Ok(Self(value)),
            Err(error) => {
                let status = if matches!(error, JsonRejection::JsonDataError(_)) {
                    StatusCode::BAD_REQUEST
                } else {
                    error.status()
                };
                Err(ApiError::new(status, "Invalid request JSON."))
            }
        }
    }
}

struct HttpTimeline(String);

impl HttpTimeline {
    fn start() -> Result<Self, ApiError> {
        iso_timestamp().map(Self).map_err(|error| {
            eprintln!("Could not format scripted session timestamp: {error}");
            ApiError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not timestamp the scripted session.",
            )
        })
    }
}

impl Timeline for HttpTimeline {
    fn now(&mut self) -> String {
        self.0.clone()
    }
    fn new_id(&mut self) -> String {
        Uuid::new_v4().to_string()
    }
}

struct ApiState {
    pool: Pool,
    initialized: OnceCell<()>,
    catalogue: Arc<Catalogue>,
    auth: Auth,
    recording_enabled: bool,
}

impl ApiState {
    async fn connection(&self) -> Result<Object, ApiError> {
        let mut connection = self.pool.get().await.map_err(|error| match error {
            PoolError::Backend(error) => ApiError::database(&error),
            PoolError::Timeout(_) | PoolError::Closed => {
                eprintln!("Session database connection pool is unavailable: {error}");
                ApiError::unavailable()
            }
            _ => {
                eprintln!("Session database connection pool failed: {error}");
                ApiError::new(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Session storage operation failed.",
                )
            }
        })?;
        self.initialized
            .get_or_try_init(|| async { SessionStore::initialize(&mut connection).await })
            .await?;
        Ok(connection)
    }

    async fn change(
        &self,
        id: &str,
        work: impl FnOnce(&mut Session, &mut HttpTimeline) -> Result<(), SimulationError> + Send,
    ) -> Result<Json<Session>, ApiError> {
        let mut connection = self.connection().await?;
        let session = SessionStore::update(&mut connection, id, |session| {
            let mut timestamp =
                HttpTimeline::start().map_err(|error| SimulationError::Decision {
                    status: error.status.as_u16(),
                    message: error.message,
                })?;
            work(session, &mut timestamp)
        })
        .await?;
        Ok(Json(session))
    }
}

pub fn configure(
    catalogue: Arc<Catalogue>,
    address: std::net::SocketAddr,
) -> Result<Router, Box<dyn std::error::Error>> {
    let operator_preview = env_value("RUST_OPERATOR_PREVIEW")?.as_deref() == Some("true");
    let Some(socket) = env_value("RUST_SESSION_DB_SOCKET")? else {
        if operator_preview {
            return Err("The operator preview requires a scripted session database.".into());
        }
        return Ok(Router::new());
    };
    if env_value("POC_DATA_MODE")?
        .as_deref()
        .is_some_and(|mode| mode != "synthetic-only")
    {
        return Err("Scripted Rust sessions only support POC_DATA_MODE=synthetic-only.".into());
    }
    let auth = Auth::from_env()?;
    if operator_preview && (!address.ip().is_loopback() || !matches!(auth, Auth::Development(_))) {
        return Err(
            "The operator preview requires loopback and development authentication.".into(),
        );
    }
    let recording_enabled = env_value("ENABLE_SYNTHETIC_RECORDING")?.as_deref() == Some("true");
    let socket = PathBuf::from(socket);
    let metadata = socket.metadata()?;
    if !socket.is_absolute() || !metadata.is_dir() || metadata.permissions().mode() & 0o777 != 0o700
    {
        return Err("RUST_SESSION_DB_SOCKET must name an absolute, private PostgreSQL socket directory (mode 0700).".into());
    }
    let user = env_value("RUST_SESSION_DB_USER")?
        .filter(|value| !value.is_empty())
        .ok_or("RUST_SESSION_DB_USER is required.")?;
    let database = env_value("RUST_SESSION_DB_NAME")?
        .filter(|value| !value.is_empty())
        .ok_or("RUST_SESSION_DB_NAME is required.")?;
    let port = env_value("RUST_SESSION_DB_PORT")?.map_or(Ok(5432), |port| port.parse::<u16>())?;
    let mut pg = tokio_postgres::Config::new();
    pg.host_path(socket)
        .port(port)
        .user(&user)
        .dbname(&database)
        .connect_timeout(Duration::from_secs(3))
        .options("-c statement_timeout=5000 -c lock_timeout=3000");
    let pool = Pool::builder(Manager::new(pg, NoTls))
        .max_size(8)
        .runtime(Runtime::Tokio1)
        .wait_timeout(Some(Duration::from_secs(2)))
        .create_timeout(Some(Duration::from_secs(4)))
        .build()?;
    let state = Arc::new(ApiState {
        pool,
        initialized: OnceCell::new(),
        catalogue,
        auth,
        recording_enabled,
    });
    let api = routes(Arc::clone(&state));
    if operator_preview {
        Ok(api.merge(operator::routes(state, format!("http://{address}"))))
    } else {
        Ok(api)
    }
}

#[path = "operator.rs"]
mod operator;

fn routes(state: Arc<ApiState>) -> Router {
    Router::new()
        .route("/api/health", get(deep_health))
        .route("/api/analytics", get(analytics))
        .route("/api/sessions", get(list).post(create))
        .route("/api/sessions/{id}", get(snapshot).delete(delete_session))
        .route("/api/sessions/{id}/export", get(export))
        .merge(recording_routes())
        .route("/api/sessions/{id}/advance", post(advance))
        .route("/api/sessions/{id}/manual", post(manual))
        .route("/api/sessions/{id}/fallback", post(fallback))
        .route(
            "/api/sessions/{id}/transcript/manual",
            post(manual_transcript),
        )
        .route("/api/sessions/{id}/transcript/note", post(operator_note))
        .route("/api/sessions/{id}/facts/{key}/confirm", post(confirm_fact))
        .route("/api/sessions/{id}/location/verify", post(verify_location))
        .route(
            "/api/sessions/{id}/dispatch/approve",
            post(approve_dispatch),
        )
        .route("/api/sessions/{id}/dispatch/reject", post(reject_dispatch))
        .route("/api/sessions/{id}/record", patch(edit_record))
        .route("/api/sessions/{id}/record/approve", post(approve_record))
        .route("/api/sessions/{id}/audit/verify", get(verify_integrity))
        .layer(DefaultBodyLimit::max(256 * 1024))
        .route_layer(middleware::from_fn_with_state(
            Arc::clone(&state),
            authenticate,
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-store"),
        ))
        .with_state(state)
}

async fn deep_health(State(state): State<Arc<ApiState>>) -> Result<Response, ApiError> {
    let availability = async {
        let connection = state.connection().await?;
        SessionStore::ping(&connection).await?;
        Ok::<(), ApiError>(())
    }
    .await;
    let (status, service_state, database_state) = match availability {
        Ok(()) => (StatusCode::OK, "ok", "ok"),
        Err(error) if error.status == StatusCode::SERVICE_UNAVAILABLE => {
            (StatusCode::SERVICE_UNAVAILABLE, "degraded", "unavailable")
        }
        Err(error) => return Err(error),
    };
    Ok((
        status,
        Json(json!({
            "status": service_state,
            "service": "northstar-112-poc",
            "version": env!("CARGO_PKG_VERSION"),
            "mode": "simulation",
            "timestamp": HttpTimeline::start()?.0,
            "database": { "status": database_state },
            "dependencies": [],
            "liveTurnQueue": { "inFlight": 0, "waiting": 0 },
        })),
    )
        .into_response())
}

#[derive(Serialize)]
struct Analytics {
    fabric: Fabric,
    activity: Activity,
}

#[derive(Serialize)]
struct Fabric {
    status: &'static str,
}

async fn analytics(State(state): State<Arc<ApiState>>) -> Result<Json<Analytics>, ApiError> {
    let connection = state.connection().await?;
    Ok(Json(Analytics {
        fabric: Fabric {
            status: "not-configured",
        },
        activity: SessionStore::activity(&**connection).await?,
    }))
}

async fn authenticate(
    State(state): State<Arc<ApiState>>,
    mut request: Request,
    next: Next,
) -> Result<Response, ApiError> {
    let identity = state.auth.identity(request.headers()).await?;
    request.extensions_mut().insert(Arc::new(identity));
    Ok(next.run(request).await)
}

fn text(value: &str, max_chars: usize, allow_empty: bool) -> Result<(), ApiError> {
    if (!allow_empty && value.is_empty())
        || value.contains('\0')
        || value.encode_utf16().count() > max_chars
    {
        return Err(ApiError::invalid("Invalid request text."));
    }
    Ok(())
}

fn session_id(id: &str) -> Result<(), ApiError> {
    text(id, 200, false)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Create {
    scenario_id: String,
    mode: Option<String>,
    synthetic_only: Option<bool>,
    assistance_mode: Option<String>,
}

async fn create(
    State(state): State<Arc<ApiState>>,
    Input(body): Input<Create>,
) -> Result<(StatusCode, Json<Session>), ApiError> {
    text(&body.scenario_id, 200, false)?;
    if body.mode.as_deref().is_some_and(|mode| mode != "scenario")
        || body.synthetic_only == Some(false)
        || body.assistance_mode.is_some()
    {
        return Err(ApiError::invalid(
            "This Rust preview supports scripted synthetic scenarios only.",
        ));
    }
    let scenario = state
        .catalogue
        .get(&body.scenario_id)
        .ok_or_else(|| ApiError::new(StatusCode::NOT_FOUND, "Scenario not found."))?;
    let session = Session::new(scenario, &mut HttpTimeline::start()?);
    let mut connection = state.connection().await?;
    SessionStore::create(&mut connection, &session).await?;
    Ok((StatusCode::CREATED, Json(session)))
}

#[derive(Deserialize)]
struct ListQuery {
    limit: Option<i64>,
    offset: Option<i64>,
}

async fn list(
    State(state): State<Arc<ApiState>>,
    query: Result<Query<ListQuery>, QueryRejection>,
) -> Result<Json<Vec<SessionSummary>>, ApiError> {
    let Query(query) = query.map_err(|_| ApiError::invalid("Invalid session pagination."))?;
    let limit = query.limit.unwrap_or(50);
    let offset = query.offset.unwrap_or(0);
    if !(1..=100).contains(&limit) || !(0..=1_000_000).contains(&offset) {
        return Err(ApiError::invalid("Invalid session pagination."));
    }
    let connection = state.connection().await?;
    Ok(Json(SessionStore::list(&connection, limit, offset).await?))
}

async fn snapshot(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    let connection = state.connection().await?;
    Ok(Json(SessionStore::get(&connection, &id).await?))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionExport {
    schema_version: u8,
    data_mode: &'static str,
    exported_at: String,
    session: Session,
    revisions: Vec<Session>,
    recordings: Vec<RecordingSummary>,
}

async fn export(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    session_id(&id)?;
    let mut connection = state.connection().await?;
    let history = SessionStore::history(&mut connection, &id).await?;
    let session = history
        .revisions
        .last()
        .cloned()
        .ok_or(StoreError::NotFound)?;
    let id = session.id();
    let attachment = if id
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        format!("attachment; filename=\"session-{id}.json\"")
    } else {
        "attachment; filename=\"session.json\"".to_owned()
    };
    Ok((
        [(header::CONTENT_DISPOSITION, attachment)],
        Json(SessionExport {
            schema_version: 1,
            data_mode: "synthetic",
            exported_at: HttpTimeline::start()?.0,
            session,
            revisions: history.revisions,
            recordings: history.recordings,
        }),
    )
        .into_response())
}

async fn delete_session(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    session_id(&id)?;
    let connection = state.connection().await?;
    SessionStore::delete(&connection, &id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[path = "session_recordings.rs"]
mod session_recordings;
use session_recordings::recording_routes;

async fn advance(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    state
        .change(&id, |session, timeline| {
            session.advance(scenario(&state.catalogue, session)?, timeline)
        })
        .await
}

fn scenario<'a>(
    catalogue: &'a Catalogue,
    session: &Session,
) -> Result<&'a northstar_domain::scenarios::Scenario, SimulationError> {
    catalogue
        .get(session.scenario_id())
        .ok_or_else(|| SimulationError::Decision {
            status: 500,
            message: "Scenario definition not found.".to_owned(),
        })
}

#[derive(Deserialize)]
struct Toggle {
    enabled: bool,
}

async fn manual(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
    Input(body): Input<Toggle>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    state
        .change(&id, |session, timeline| {
            session.set_manual_mode(body.enabled, timeline);
            Ok(())
        })
        .await
}

#[derive(Deserialize)]
struct Fallback {
    action: FallbackAction,
}

async fn fallback(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
    Input(body): Input<Fallback>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    state
        .change(&id, |session, timeline| {
            session.record_fallback(body.action, timeline);
            Ok(())
        })
        .await
}

#[derive(Deserialize)]
struct Note {
    text: String,
}

async fn manual_transcript(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
    Input(body): Input<Note>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    text(&body.text, 2000, false)?;
    state
        .change(&id, |session, timeline| {
            session.add_manual_transcript(&body.text, timeline)
        })
        .await
}

async fn operator_note(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
    Input(body): Input<Note>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    text(&body.text, 500, false)?;
    state
        .change(&id, |session, timeline| {
            session.add_operator_note(&body.text, timeline)
        })
        .await
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum ReviewedAssertion {
    Present,
    Absent,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Fact {
    role: Role,
    value: String,
    expected_source_line_id: Option<String>,
    assertion: Option<ReviewedAssertion>,
}

async fn confirm_fact(
    State(state): State<Arc<ApiState>>,
    Extension(identity): Extension<Arc<Identity>>,
    Path((id, key)): Path<(String, String)>,
    Input(body): Input<Fact>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    text(&key, 200, false)?;
    text(body.value.trim(), 1000, false)?;
    if let Some(expected) = &body.expected_source_line_id {
        text(expected, 200, false)?;
    }
    identity.require(body.role.claim())?;
    let review = FactReview {
        expected_source_line_id: body.expected_source_line_id.as_deref(),
        assertion: body.assertion.map(|value| match value {
            ReviewedAssertion::Present => Assertion::Present,
            ReviewedAssertion::Absent => Assertion::Absent,
        }),
    };
    state
        .change(&id, |session, timeline| {
            session.confirm_fact(body.role, &key, &body.value, review, timeline)
        })
        .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Location {
    role: Role,
    candidate_id: String,
}

async fn verify_location(
    State(state): State<Arc<ApiState>>,
    Extension(identity): Extension<Arc<Identity>>,
    Path(id): Path<String>,
    Input(body): Input<Location>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    text(&body.candidate_id, 200, false)?;
    identity.require(body.role.claim())?;
    state
        .change(&id, |session, timeline| {
            session.verify_location(
                scenario(&state.catalogue, session)?,
                body.role,
                &body.candidate_id,
                timeline,
            )
        })
        .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Approval {
    role: Role,
    unit_id: String,
    override_reason: Option<String>,
    expected_audit_id: Option<String>,
}

async fn approve_dispatch(
    State(state): State<Arc<ApiState>>,
    Extension(identity): Extension<Arc<Identity>>,
    Path(id): Path<String>,
    Input(body): Input<Approval>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    text(&body.unit_id, 200, false)?;
    if let Some(reason) = &body.override_reason {
        text(reason.trim(), 500, false)?;
    }
    if let Some(expected) = &body.expected_audit_id {
        text(expected, 200, false)?;
    }
    identity.require(body.role.claim())?;
    state
        .change(&id, |session, timeline| {
            session.approve_dispatch(
                body.role,
                &body.unit_id,
                body.override_reason.as_deref(),
                timeline,
            )
        })
        .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Rejection {
    role: Role,
    reason: String,
    expected_audit_id: Option<String>,
}

async fn reject_dispatch(
    State(state): State<Arc<ApiState>>,
    Extension(identity): Extension<Arc<Identity>>,
    Path(id): Path<String>,
    Input(body): Input<Rejection>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    text(body.reason.trim(), 500, false)?;
    if let Some(expected) = &body.expected_audit_id {
        text(expected, 200, false)?;
    }
    identity.require(body.role.claim())?;
    state
        .change(&id, |session, timeline| {
            session.reject_dispatch(body.role, &body.reason, timeline)
        })
        .await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Edit {
    role: Role,
    changes: Map<String, Value>,
    expected_revision: u32,
}

async fn edit_record(
    State(state): State<Arc<ApiState>>,
    Extension(identity): Extension<Arc<Identity>>,
    Path(id): Path<String>,
    Input(body): Input<Edit>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    identity.require(body.role.claim())?;
    if body.changes.is_empty() {
        return Err(ApiError::invalid("At least one edited field is required."));
    }
    let fields = body
        .changes
        .iter()
        .map(|(key, value)| {
            let field: RecordField = serde_json::from_value(json!(key))
                .map_err(|_| ApiError::invalid("Only editable record fields are accepted."))?;
            let value = value
                .as_str()
                .ok_or_else(|| ApiError::invalid("Only text record fields are accepted."))?
                .trim();
            text(
                value,
                if field == RecordField::Summary {
                    4000
                } else {
                    500
                },
                false,
            )?;
            Ok((field, value))
        })
        .collect::<Result<Vec<_>, ApiError>>()?;
    state
        .change(&id, |session, timeline| {
            check_revision(session, body.expected_revision, "saving")?;
            session.edit_record(&fields, body.role, timeline)
        })
        .await
}

fn check_revision(session: &Session, expected: u32, action: &str) -> Result<(), SimulationError> {
    if session.record_revision() == expected {
        return Ok(());
    }
    Err(SimulationError::Decision {
        status: 409,
        message: format!("The draft changed. Review the latest revision before {action}."),
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Review {
    role: Role,
    acknowledged_fields: Vec<String>,
    note: String,
    expected_revision: u32,
}

async fn approve_record(
    State(state): State<Arc<ApiState>>,
    Extension(identity): Extension<Arc<Identity>>,
    Path(id): Path<String>,
    Input(body): Input<Review>,
) -> Result<Json<Session>, ApiError> {
    session_id(&id)?;
    text(body.note.trim(), 2000, true)?;
    if body.acknowledged_fields.len() > 100 {
        return Err(ApiError::invalid("Too many acknowledged fields."));
    }
    for field in &body.acknowledged_fields {
        text(field, 200, false)?;
    }
    identity.require(body.role.claim())?;
    let acknowledged = body
        .acknowledged_fields
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>();
    state
        .change(&id, |session, timeline| {
            check_revision(session, body.expected_revision, "approval")?;
            session.approve_record(
                Some(RecordReview {
                    role: body.role,
                    acknowledged_fields: &acknowledged,
                    note: &body.note,
                }),
                timeline,
            )
        })
        .await
}

async fn verify_integrity(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
) -> Result<Json<Integrity>, ApiError> {
    session_id(&id)?;
    let mut connection = state.connection().await?;
    Ok(Json(
        SessionStore::verify_integrity(&mut connection, &id).await?,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::tests::{development_auth, token};
    use axum::body::{to_bytes, Body};
    use tower::ServiceExt;

    async fn request(
        router: &Router,
        method: &str,
        uri: &str,
        bearer: Option<&str>,
        body: Option<Value>,
        expected: StatusCode,
    ) -> Value {
        let mut request = Request::builder().method(method).uri(uri);
        if let Some(bearer) = bearer {
            request = request.header(header::AUTHORIZATION, format!("Bearer {bearer}"));
        }
        let body = body.map_or_else(Body::empty, |json| Body::from(json.to_string()));
        let response = router
            .clone()
            .oneshot(
                request
                    .header(header::CONTENT_TYPE, "application/json")
                    .body(body)
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
        if expected == StatusCode::UNAUTHORIZED {
            assert_eq!(response.headers()[header::WWW_AUTHENTICATE], "Bearer");
        }
        if expected == StatusCode::OK {
            if let Some(id) = uri
                .strip_prefix("/api/sessions/")
                .and_then(|path| path.strip_suffix("/export"))
            {
                assert_eq!(
                    response.headers()[header::CONTENT_DISPOSITION],
                    format!("attachment; filename=\"session-{id}.json\"")
                );
            }
        }
        let status = response.status();
        let bytes = to_bytes(response.into_body(), 1024 * 1024).await.unwrap();
        if expected == StatusCode::NO_CONTENT {
            assert_eq!(status, expected, "{method} {uri}");
            assert!(bytes.is_empty());
            return Value::Null;
        }
        let json = serde_json::from_slice::<Value>(&bytes).unwrap();
        assert_eq!(status, expected, "{method} {uri}: {json}");
        json
    }

    #[tokio::test]
    async fn database_outage_degrades_only_authenticated_deep_health() {
        let pool = Pool::builder(Manager::new(tokio_postgres::Config::new(), NoTls))
            .build()
            .unwrap();
        pool.close();
        let catalogue = Arc::new(Catalogue::load().unwrap());
        let (auth, key) = development_auth();
        let router = crate::app(
            crate::numbers::render().unwrap(),
            Arc::clone(&catalogue),
            routes(Arc::new(ApiState {
                pool,
                initialized: OnceCell::new(),
                catalogue,
                auth,
                recording_enabled: false,
            })),
        );
        let token = token(&key, &["operator"]);
        request(
            &router,
            "GET",
            "/api/health",
            None,
            None,
            StatusCode::UNAUTHORIZED,
        )
        .await;
        let health = request(
            &router,
            "GET",
            "/api/health",
            Some(&token),
            None,
            StatusCode::SERVICE_UNAVAILABLE,
        )
        .await;
        assert_eq!(health["status"], "degraded");
        assert_eq!(health["database"]["status"], "unavailable");
        let live = request(
            &router,
            "GET",
            "/api/health/live",
            None,
            None,
            StatusCode::OK,
        )
        .await;
        assert_eq!(live["status"], "ok");
        request(
            &router,
            "GET",
            "/api/sessions",
            Some(&token),
            None,
            StatusCode::SERVICE_UNAVAILABLE,
        )
        .await;
        request(
            &router,
            "POST",
            "/api/sessions/unused/recordings",
            Some(&token),
            Some(json!({"syntheticOnly":true,"contentType":"audio/wav"})),
            StatusCode::SERVICE_UNAVAILABLE,
        )
        .await;
    }

    #[tokio::test]
    #[ignore = "requires a disposable PostgreSQL database in NORTHSTAR_TEST_PG"]
    async fn authenticated_http_updates_persist_and_refusals_do_not() {
        let dsn = std::env::var("NORTHSTAR_TEST_PG")
            .expect("set NORTHSTAR_TEST_PG to a disposable database");
        let pool = Pool::builder(Manager::new(dsn.parse().unwrap(), NoTls))
            .build()
            .unwrap();
        let catalogue = Arc::new(Catalogue::load().unwrap());
        let (auth, key) = development_auth();
        let router = routes(Arc::new(ApiState {
            pool: pool.clone(),
            initialized: OnceCell::new(),
            catalogue,
            auth,
            recording_enabled: true,
        }));
        let operator_token = token(&key, &["operator"]);
        let operator = Some(operator_token.as_str());
        let forbidden = token(&key, &["observer"]);
        let collection = "/api/sessions";
        let health = request(
            &router,
            "GET",
            "/api/health",
            operator,
            None,
            StatusCode::OK,
        )
        .await;
        assert_eq!(health["database"]["status"], "ok");
        request(
            &router,
            "GET",
            "/api/analytics",
            None,
            None,
            StatusCode::UNAUTHORIZED,
        )
        .await;
        let report = request(
            &router,
            "GET",
            "/api/analytics",
            operator,
            None,
            StatusCode::OK,
        )
        .await;
        assert_eq!(report["fabric"]["status"], "not-configured");
        assert_eq!(report["activity"]["source"], "postgresql");
        assert_eq!(report["activity"]["liveSessions"], 0);
        let connection = pool.get().await.unwrap();
        request(
            &router,
            "GET",
            collection,
            None,
            None,
            StatusCode::UNAUTHORIZED,
        )
        .await;
        request(
            &router,
            "GET",
            collection,
            Some(&forbidden),
            None,
            StatusCode::FORBIDDEN,
        )
        .await;
        request(
            &router,
            "GET",
            "/api/sessions?offset=bad",
            operator,
            None,
            StatusCode::BAD_REQUEST,
        )
        .await;
        for invalid in [
            json!({"scenarioId": 1}),
            json!({"scenarioId": "fi-chest-pain", "mode": "live"}),
        ] {
            request(
                &router,
                "POST",
                collection,
                operator,
                Some(invalid),
                StatusCode::BAD_REQUEST,
            )
            .await;
        }
        let initial = request(
            &router,
            "POST",
            collection,
            operator,
            Some(json!({"scenarioId": "fi-chest-pain"})),
            StatusCode::CREATED,
        )
        .await;
        let id = initial["id"].as_str().unwrap().to_owned();
        let path = format!("{collection}/{id}");
        let mut state = initial;
        for _ in 0..15 {
            if state["record"].is_object() {
                break;
            }
            state = request(
                &router,
                "POST",
                &format!("{path}/advance"),
                operator,
                None,
                StatusCode::OK,
            )
            .await;
        }
        assert!(state["record"].is_object());
        let location = state["locations"][0]["id"].as_str().unwrap();
        let verify_path = format!("{path}/location/verify");
        request(
            &router,
            "POST",
            &verify_path,
            operator,
            Some(json!({"role": "supervisor", "candidateId": location})),
            StatusCode::FORBIDDEN,
        )
        .await;
        request(
            &router,
            "POST",
            &verify_path,
            operator,
            Some(json!({"role": "operator", "candidateId": location})),
            StatusCode::OK,
        )
        .await;
        let approved = request(
            &router,
            "POST",
            &format!("{path}/dispatch/approve"),
            operator,
            Some(json!({"role": "operator", "unitId": "MED-214"})),
            StatusCode::OK,
        )
        .await;
        assert_eq!(approved["dispatchApproved"], true);
        request(&router, "PATCH", &format!("{path}/record"), operator, Some(json!({"role": "operator", "expectedRevision": 999, "changes": {"summary": "Stale edit"}})), StatusCode::CONFLICT).await;
        assert_eq!(
            request(&router, "GET", &path, operator, None, StatusCode::OK).await,
            approved
        );
        let list = request(&router, "GET", collection, operator, None, StatusCode::OK).await;
        let summary = list
            .as_array()
            .unwrap()
            .iter()
            .find(|row| row["id"] == id)
            .unwrap();
        assert_eq!(summary["dispatch"], "approved");
        assert_eq!(
            summary["transcriptLines"],
            approved["transcript"].as_array().unwrap().len()
        );
        assert!(summary.get("audit").is_none());
        let audit = request(
            &router,
            "GET",
            &format!("{path}/audit/verify"),
            operator,
            None,
            StatusCode::OK,
        )
        .await;
        assert_eq!(audit["verified"], true);
        let recording_path = format!("{path}/recordings");
        request(
            &router,
            "POST",
            &recording_path,
            operator,
            Some(json!({"syntheticOnly":false,"contentType":"audio/wav"})),
            StatusCode::BAD_REQUEST,
        )
        .await;
        let started = request(
            &router,
            "POST",
            &recording_path,
            operator,
            Some(json!({"syntheticOnly":true,"contentType":"audio/wav"})),
            StatusCode::CREATED,
        )
        .await;
        let recording_id = started["id"].as_str().unwrap();
        let chunk_path = format!("{recording_path}/{recording_id}/chunks");
        let chunk = axum::body::Bytes::from(vec![42; CHUNK_LIMIT]);
        let upload = async |sequence: u32, bytes: axum::body::Bytes, expected| {
            let response = router
                .clone()
                .oneshot(
                    Request::builder()
                        .method("PUT")
                        .uri(format!("{chunk_path}/{sequence}"))
                        .header(header::AUTHORIZATION, format!("Bearer {operator_token}"))
                        .header(header::CONTENT_TYPE, "application/octet-stream")
                        .body(Body::from(bytes))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
            let status = response.status();
            let bytes = to_bytes(response.into_body(), 4096).await.unwrap();
            assert_eq!(status, expected, "{}", String::from_utf8_lossy(&bytes));
        };
        upload(1, chunk.clone(), StatusCode::CONFLICT).await;
        upload(
            0,
            axum::body::Bytes::from(vec![42; CHUNK_LIMIT + 1]),
            StatusCode::PAYLOAD_TOO_LARGE,
        )
        .await;
        upload(0, chunk.clone(), StatusCode::OK).await;
        upload(0, chunk.clone(), StatusCode::OK).await;
        upload(
            0,
            axum::body::Bytes::from_static(b"different"),
            StatusCode::CONFLICT,
        )
        .await;
        let next_chunk = axum::body::Bytes::from(vec![43; CHUNK_LIMIT]);
        for sequence in 1..20 {
            upload(sequence, next_chunk.clone(), StatusCode::OK).await;
        }
        upload(
            20,
            axum::body::Bytes::from_static(b"+"),
            StatusCode::PAYLOAD_TOO_LARGE,
        )
        .await;
        let complete_path = format!("{recording_path}/{recording_id}/complete");
        let recording = request(
            &router,
            "POST",
            &complete_path,
            operator,
            None,
            StatusCode::OK,
        )
        .await;
        assert_eq!(recording["status"], "completed");
        assert_eq!(recording["byteLength"], 20 * CHUNK_LIMIT);
        assert_eq!(recording["chunks"], 20);
        assert_eq!(
            request(
                &router,
                "POST",
                &complete_path,
                operator,
                None,
                StatusCode::OK
            )
            .await,
            recording
        );
        upload(20, chunk.clone(), StatusCode::CONFLICT).await;
        let audio = router
            .clone()
            .oneshot(
                Request::builder()
                    .uri(format!("{recording_path}/{recording_id}/audio"))
                    .header(header::AUTHORIZATION, format!("Bearer {operator_token}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(audio.status(), StatusCode::OK);
        assert_eq!(audio.headers()[header::CACHE_CONTROL], "no-store");
        assert_eq!(audio.headers()[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
        assert_eq!(audio.headers()[header::CONTENT_TYPE], "audio/wav");
        let bytes = to_bytes(audio.into_body(), 20 * CHUNK_LIMIT).await.unwrap();
        assert_eq!(bytes.len(), 20 * CHUNK_LIMIT);
        assert_eq!(&bytes[..CHUNK_LIMIT], chunk.as_ref());
        assert!(bytes[CHUNK_LIMIT..].iter().all(|byte| *byte == 43));
        let recording_audit = request(
            &router,
            "GET",
            &format!("{path}/audit/verify"),
            operator,
            None,
            StatusCode::OK,
        )
        .await;
        assert_eq!(recording_audit["verified"], true);
        assert_eq!(
            recording_audit["eventCount"].as_u64().unwrap(),
            audit["eventCount"].as_u64().unwrap() + 2
        );
        let export = request(
            &router,
            "GET",
            &format!("{path}/export"),
            operator,
            None,
            StatusCode::OK,
        )
        .await;
        assert_eq!(export["schemaVersion"], 1);
        assert_eq!(export["dataMode"], "synthetic");
        assert_eq!(export["session"]["dispatchApproved"], true);
        let revisions = export["revisions"].as_array().unwrap();
        assert_eq!(revisions[0]["transcript"], json!([]));
        assert_eq!(revisions.last(), Some(&export["session"]));
        assert_eq!(export["recordings"], json!([recording]));
        request(
            &router,
            "DELETE",
            &path,
            None,
            None,
            StatusCode::UNAUTHORIZED,
        )
        .await;
        request(
            &router,
            "DELETE",
            &path,
            operator,
            None,
            StatusCode::NO_CONTENT,
        )
        .await;
        request(
            &router,
            "GET",
            &format!("{path}/export"),
            operator,
            None,
            StatusCode::NOT_FOUND,
        )
        .await;
        assert_eq!(
            connection
                .query_one(
                    "SELECT count(*) FROM session_recordings WHERE session_id = $1",
                    &[&id],
                )
                .await
                .unwrap()
                .get::<_, i64>(0),
            0
        );

        let live_id = Uuid::new_v4().to_string();
        let live_snapshot = json!({"workflowMode": "live"});
        connection
            .execute(
                "INSERT INTO sessions (id, snapshot, updated_at) VALUES ($1, $2, now())",
                &[&live_id, &live_snapshot],
            )
            .await
            .unwrap();
        let live = format!("{collection}/{live_id}");
        for (method, endpoint) in [
            ("GET", live.clone()),
            ("GET", format!("{live}/export")),
            ("POST", format!("{live}/advance")),
            ("DELETE", live),
        ] {
            request(
                &router,
                method,
                &endpoint,
                operator,
                None,
                StatusCode::NOT_FOUND,
            )
            .await;
        }
        assert_eq!(
            connection
                .execute("DELETE FROM sessions WHERE id = $1", &[&live_id])
                .await
                .unwrap(),
            1
        );
    }
}
