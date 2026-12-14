use super::*;
use askama::Template;
use axum::{
    http::{HeaderMap, HeaderName},
    response::{Html, Redirect},
    Form,
};
use northstar_domain::scenarios::{Metadata, Summary};
use std::{collections::HashMap, time::Instant};
use tokio::sync::Mutex;

const COOKIE: &str = "northstar_preview";
const COOKIE_SCOPE: &str = "Path=/operator; HttpOnly; Secure; SameSite=Strict";
const TOKEN_LIMIT: usize = 3800;
const SESSION_TTL: Duration = Duration::from_secs(1800);
const MAX_SESSIONS: usize = 128;

struct Operator {
    api: Arc<ApiState>,
    origin: String,
    sessions: Mutex<HashMap<Uuid, BrowserSession>>,
}

struct BrowserSession {
    token: String,
    expires: Instant,
}

pub(super) fn routes(api: Arc<ApiState>, origin: String) -> Router {
    Router::new()
        .route("/operator", get(home))
        .route("/operator/sign-in", post(sign_in))
        .route("/operator/sign-out", post(sign_out))
        .route("/operator/sessions", post(start))
        .route("/operator/sessions/{id}", get(session))
        .route("/operator/sessions/{id}/advance", post(advance_turn))
        .route("/operator/sessions/{id}/manual", post(set_manual))
        .route("/operator/sessions/{id}/manual-note", post(save_manual_note))
        .route("/operator/sessions/{id}/note", post(save_note))
        .route("/operator/sessions/{id}/fallback", post(select_fallback))
        .route("/operator/sessions/{id}/audit", get(audit_report))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .layer(SetResponseHeaderLayer::overriding(header::CACHE_CONTROL, HeaderValue::from_static("no-store")))
        .layer(SetResponseHeaderLayer::overriding(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(
            "default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        )))
        .layer(SetResponseHeaderLayer::overriding(HeaderName::from_static("referrer-policy"), HeaderValue::from_static("same-origin")))
        .with_state(Arc::new(Operator { api, origin, sessions: Mutex::new(HashMap::new()) }))
}

struct PageError(ApiError);

impl IntoResponse for PageError {
    fn into_response(self) -> Response {
        let error = self.0;
        let mut response = page(ErrorPage {
            message: &error.message,
        });
        if response.status() == StatusCode::OK {
            *response.status_mut() = error.status;
        }
        response
    }
}

impl From<StoreError> for PageError {
    fn from(error: StoreError) -> Self {
        Self(error.into())
    }
}

impl From<ApiError> for PageError {
    fn from(error: ApiError) -> Self {
        Self(error)
    }
}

fn page(template: impl Template) -> Response {
    match template.render() {
        Ok(html) => Html(html).into_response(),
        Err(error) => {
            eprintln!("Could not render the operator preview: {error}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

#[derive(Template)]
#[template(path = "operator-login.html")]
struct LoginPage;

#[derive(Template)]
#[template(path = "operator-error.html")]
struct ErrorPage<'a> {
    message: &'a str,
}

#[derive(Template)]
#[template(path = "operator-home.html")]
struct HomePage<'a> {
    catalogue: Vec<Summary<'a>>,
    saved: Vec<SessionSummary>,
}

#[derive(Template)]
#[template(path = "operator-session.html")]
struct SessionPage<'a> {
    session: Session,
    scenario: &'a Metadata,
}

#[derive(Template)]
#[template(path = "operator-audit.html")]
struct AuditPage<'a> {
    id: &'a str,
    integrity: Integrity,
}

impl Operator {
    fn check_origin(&self, headers: &HeaderMap) -> Result<(), PageError> {
        let values = headers.get_all(header::ORIGIN);
        let mut values = values.iter();
        if values.next().and_then(|value| value.to_str().ok()) == Some(self.origin.as_str())
            && values.next().is_none()
        {
            return Ok(());
        }
        Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "Submit the form from the local operator preview.",
        )
        .into())
    }

    async fn validate_token(&self, token: &str) -> Result<(), PageError> {
        if token.len() > TOKEN_LIMIT
            || token.is_empty()
            || !token
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
        {
            return Err(ApiError::invalid("Enter a valid development bearer token.").into());
        }
        let mut headers = HeaderMap::new();
        // The character check above limits the token to valid JWT/header characters.
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_str(&format!("Bearer {token}"))
                .map_err(|_| ApiError::invalid("Invalid development bearer token."))?,
        );
        self.api.auth.identity(&headers).await?;
        Ok(())
    }

    async fn session_auth(&self, headers: &HeaderMap) -> Result<(), PageError> {
        let token = {
            let mut sessions = self.sessions.lock().await;
            sessions.retain(|_, session| session.expires > Instant::now());
            session_cookie(headers)
                .and_then(|id| sessions.get(&id))
                .map(|session| session.token.clone())
        }
        .ok_or_else(|| {
            ApiError::new(
                StatusCode::UNAUTHORIZED,
                "Sign in to the local operator preview.",
            )
        })?;
        self.validate_token(&token).await
    }

    async fn authorize_form(&self, headers: &HeaderMap) -> Result<(), PageError> {
        self.check_origin(headers)?;
        self.session_auth(headers).await
    }
}

fn session_cookie(headers: &HeaderMap) -> Option<Uuid> {
    let mut tokens = headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|header| header.to_str().ok())
        .flat_map(|header| header.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .filter_map(|(name, token)| (name == COOKIE).then_some(token));
    let id = Uuid::parse_str(tokens.next()?).ok()?;
    tokens.next().is_none().then_some(id)
}

#[derive(Deserialize)]
struct Login {
    token: String,
}

async fn sign_in(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Form(login): Form<Login>,
) -> Result<Response, PageError> {
    state.check_origin(&headers)?;
    let token = login.token.trim();
    state.validate_token(token).await?;
    let mut sessions = state.sessions.lock().await;
    let now = Instant::now();
    sessions.retain(|_, session| session.expires > now);
    if let Some(previous) = session_cookie(&headers) {
        sessions.remove(&previous);
    }
    if sessions.len() >= MAX_SESSIONS {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "The local operator preview has too many active sign-ins.",
        )
        .into());
    }
    let id = Uuid::new_v4();
    sessions.insert(
        id,
        BrowserSession {
            token: token.to_owned(),
            expires: now + SESSION_TTL,
        },
    );
    Ok((
        [(
            header::SET_COOKIE,
            format!(
                "{COOKIE}={id}; {COOKIE_SCOPE}; Max-Age={}",
                SESSION_TTL.as_secs()
            ),
        )],
        Redirect::to("/operator"),
    )
        .into_response())
}

async fn sign_out(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
) -> Result<Response, PageError> {
    state.check_origin(&headers)?;
    if let Some(id) = session_cookie(&headers) {
        state.sessions.lock().await.remove(&id);
    }
    Ok((
        [(
            header::SET_COOKIE,
            format!("{COOKIE}=; {COOKIE_SCOPE}; Max-Age=0"),
        )],
        Redirect::to("/operator"),
    )
        .into_response())
}

async fn home(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
) -> Result<Response, PageError> {
    if session_cookie(&headers).is_none() {
        return Ok(page(LoginPage));
    }
    if let Err(error) = state.session_auth(&headers).await {
        if error.0.status == StatusCode::UNAUTHORIZED {
            return Ok((
                [(
                    header::SET_COOKIE,
                    format!("{COOKIE}=; {COOKIE_SCOPE}; Max-Age=0"),
                )],
                Redirect::to("/operator"),
            )
                .into_response());
        }
        return Err(error);
    }
    let connection = state.api.connection().await?;
    let saved = SessionStore::list(&connection, 50, 0)
        .await?
        .into_iter()
        .filter(|item| Uuid::parse_str(item.id()).is_ok())
        .collect();
    Ok(page(HomePage {
        catalogue: state.api.catalogue.summaries().take(20).collect(),
        saved,
    }))
}

#[derive(Deserialize)]
struct Start {
    scenario_id: String,
}

async fn start(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Form(form): Form<Start>,
) -> Result<Redirect, PageError> {
    state.authorize_form(&headers).await?;
    let (_, Json(session)) = create(
        State(Arc::clone(&state.api)),
        Input(Create {
            scenario_id: form.scenario_id,
            mode: None,
            synthetic_only: Some(true),
            assistance_mode: None,
        }),
    )
    .await?;
    Ok(redirect_to_session(session.id()))
}

fn preview_id(id: &str) -> Result<(), PageError> {
    Uuid::parse_str(id)
        .map(|_| ())
        .map_err(|_| ApiError::invalid("Invalid saved session ID.").into())
}

fn redirect_to_session(id: &str) -> Redirect {
    Redirect::to(&format!("/operator/sessions/{id}"))
}

async fn session(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Response, PageError> {
    state.session_auth(&headers).await?;
    preview_id(&id)?;
    let Json(session) = snapshot(State(Arc::clone(&state.api)), Path(id)).await?;
    let metadata = &scenario(&state.api.catalogue, &session)
        .map_err(StoreError::from)?
        .metadata;
    Ok(page(SessionPage {
        session,
        scenario: metadata,
    }))
}

async fn advance_turn(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Redirect, PageError> {
    state.authorize_form(&headers).await?;
    preview_id(&id)?;
    let Json(_) = advance(State(Arc::clone(&state.api)), Path(id.clone())).await?;
    Ok(redirect_to_session(&id))
}

async fn set_manual(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(toggle): Form<Toggle>,
) -> Result<Redirect, PageError> {
    state.authorize_form(&headers).await?;
    preview_id(&id)?;
    let Json(_) = manual(
        State(Arc::clone(&state.api)),
        Path(id.clone()),
        Input(toggle),
    )
    .await?;
    Ok(redirect_to_session(&id))
}

async fn save_note(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(note): Form<Note>,
) -> Result<Redirect, PageError> {
    state.authorize_form(&headers).await?;
    preview_id(&id)?;
    let Json(_) =
        operator_note(State(Arc::clone(&state.api)), Path(id.clone()), Input(note)).await?;
    Ok(redirect_to_session(&id))
}

async fn save_manual_note(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(note): Form<Note>,
) -> Result<Redirect, PageError> {
    state.authorize_form(&headers).await?;
    preview_id(&id)?;
    let Json(_) =
        manual_transcript(State(Arc::clone(&state.api)), Path(id.clone()), Input(note)).await?;
    Ok(redirect_to_session(&id))
}

async fn select_fallback(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(choice): Form<Fallback>,
) -> Result<Redirect, PageError> {
    state.authorize_form(&headers).await?;
    preview_id(&id)?;
    let Json(_) = fallback(
        State(Arc::clone(&state.api)),
        Path(id.clone()),
        Input(choice),
    )
    .await?;
    Ok(redirect_to_session(&id))
}

async fn audit_report(
    State(state): State<Arc<Operator>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Response, PageError> {
    state.session_auth(&headers).await?;
    preview_id(&id)?;
    let Json(integrity) = verify_integrity(State(Arc::clone(&state.api)), Path(id.clone())).await?;
    Ok(page(AuditPage { id: &id, integrity }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::tests::{development_auth, token};
    use axum::body::{to_bytes, Body};
    use tower::ServiceExt;

    #[tokio::test]
    #[ignore = "requires a disposable PostgreSQL database in NORTHSTAR_TEST_PG"]
    async fn operator_forms_use_an_opaque_session_and_require_same_origin() {
        let dsn = std::env::var("NORTHSTAR_TEST_PG").unwrap();
        let pool = Pool::builder(Manager::new(dsn.parse().unwrap(), NoTls))
            .build()
            .unwrap();
        let catalogue = Arc::new(Catalogue::load().unwrap());
        let (auth, key) = development_auth();
        let bearer = token(&key, &["operator"]);
        let origin = "http://127.0.0.1:3102";
        let state = Arc::new(ApiState {
            pool,
            initialized: OnceCell::new(),
            catalogue: Arc::clone(&catalogue),
            auth,
            recording_enabled: false,
        });
        let router = crate::app(
            crate::numbers::render().unwrap(),
            catalogue,
            super::super::routes(Arc::clone(&state))
                .merge(routes(Arc::clone(&state), origin.to_owned())),
        );
        let request =
            async |method, uri: &str, from: Option<&str>, cookie: Option<&str>, body: String| {
                let mut request = Request::builder()
                    .method(method)
                    .uri(uri)
                    .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded");
                if let Some(from) = from {
                    request = request.header(header::ORIGIN, from);
                }
                if let Some(cookie) = cookie {
                    request = request.header(header::COOKIE, cookie);
                }
                let response = router
                    .clone()
                    .oneshot(request.body(Body::from(body)).unwrap())
                    .await
                    .unwrap();
                assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
                response
            };
        let login = format!("token={bearer}");
        let rejected = request(
            "POST",
            "/operator/sign-in",
            Some("http://127.0.0.1:1234"),
            None,
            login.clone(),
        )
        .await;
        assert_eq!(rejected.status(), StatusCode::FORBIDDEN);
        assert!(!rejected.headers().contains_key(header::SET_COOKIE));
        let signed_in = request("POST", "/operator/sign-in", Some(origin), None, login).await;
        assert_eq!(signed_in.status(), StatusCode::SEE_OTHER);
        let set_cookie = signed_in.headers()[header::SET_COOKIE].to_str().unwrap();
        for expected in [COOKIE_SCOPE, "Max-Age=1800"] {
            assert!(set_cookie.contains(expected));
        }
        assert!(!set_cookie.contains(&bearer));
        let cookie = set_cookie.split(';').next().unwrap();
        let home = request("GET", "/operator", None, Some(cookie), String::new()).await;
        assert!(home.headers()[header::CONTENT_SECURITY_POLICY]
            .to_str()
            .unwrap()
            .ends_with("form-action 'self'"));
        let html = to_bytes(home.into_body(), 65536).await.unwrap();
        let html = std::str::from_utf8(&html).unwrap();
        assert!(html.contains("Start a synthetic call") && !html.contains("<script"));
        assert_eq!(
            request("GET", "/api/sessions", None, Some(cookie), String::new())
                .await
                .status(),
            StatusCode::UNAUTHORIZED
        );
        let started = request(
            "POST",
            "/operator/sessions",
            Some(origin),
            Some(cookie),
            "scenario_id=fi-chest-pain".into(),
        )
        .await;
        assert_eq!(started.status(), StatusCode::SEE_OTHER);
        let url = started.headers()[header::LOCATION].to_str().unwrap();
        let id = url.strip_prefix("/operator/sessions/").unwrap();
        let next = format!("{url}/advance");
        assert_eq!(
            request("POST", &next, None, Some(cookie), String::new())
                .await
                .status(),
            StatusCode::FORBIDDEN
        );
        let connection = state.connection().await.unwrap();
        assert!(SessionStore::get(&connection, id)
            .await
            .unwrap()
            .transcript()
            .is_empty());
        assert_eq!(
            request("POST", &next, Some(origin), Some(cookie), String::new())
                .await
                .status(),
            StatusCode::SEE_OTHER
        );
        assert!(!SessionStore::get(&connection, id)
            .await
            .unwrap()
            .transcript()
            .is_empty());
        let session = request("GET", url, None, Some(cookie), String::new()).await;
        let html = to_bytes(session.into_body(), 65536).await.unwrap();
        let html = std::str::from_utf8(&html).unwrap();
        assert!(html.contains("Next scripted turn") && html.contains("lang=\"fi\""));
        let manual_note = format!("{url}/manual-note");
        let form = async |url: &str, body: &str| {
            request("POST", url, Some(origin), Some(cookie), body.to_owned())
                .await
                .status()
        };
        assert_eq!(
            form(&manual_note, "text=Not+manual+yet").await,
            StatusCode::BAD_REQUEST
        );
        assert_eq!(
            form(&format!("{url}/fallback"), "action=interpreter").await,
            StatusCode::SEE_OTHER
        );
        assert_eq!(
            form(&manual_note, "text=Synthetic+manual+note").await,
            StatusCode::SEE_OTHER
        );
        assert_eq!(
            form(
                &format!("{url}/note"),
                "text=%3Cimg+src%3D%2Foperator+alt%3Dcanary%3E"
            )
            .await,
            StatusCode::SEE_OTHER
        );
        let manual = request("GET", url, None, Some(cookie), String::new()).await;
        let html = to_bytes(manual.into_body(), 65536).await.unwrap();
        let html = std::str::from_utf8(&html).unwrap();
        assert!(html.contains("Synthetic manual note"));
        assert!(html.contains("Fallback action: interpreter"));
        assert!(!html.contains("<img") && html.contains("alt=canary"));
        let report = request(
            "GET",
            &format!("{url}/audit"),
            None,
            Some(cookie),
            String::new(),
        )
        .await;
        let html = to_bytes(report.into_body(), 65536).await.unwrap();
        assert!(std::str::from_utf8(&html)
            .unwrap()
            .contains("The saved audit chain verified."));
        let exit = request(
            "POST",
            "/operator/sign-out",
            Some(origin),
            Some(cookie),
            String::new(),
        )
        .await;
        assert_eq!(exit.status(), StatusCode::SEE_OTHER);
        assert_eq!(
            request("GET", url, None, Some(cookie), String::new())
                .await
                .status(),
            StatusCode::UNAUTHORIZED
        );
        SessionStore::delete(&connection, id).await.unwrap();
    }
}
