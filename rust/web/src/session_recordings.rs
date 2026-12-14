use super::*;
use axum::{body::Bytes, extract::rejection::BytesRejection, http::HeaderMap, routing::put};

pub(super) fn recording_routes() -> Router<Arc<ApiState>> {
    Router::new()
        .route(
            "/api/sessions/{id}/recordings",
            get(list_recordings).post(create_recording),
        )
        .route(
            "/api/sessions/{id}/recordings/{recording}/chunks/{sequence}",
            put(append_recording).layer(DefaultBodyLimit::max(CHUNK_LIMIT)),
        )
        .route(
            "/api/sessions/{id}/recordings/{recording}/complete",
            post(complete_recording),
        )
        .route(
            "/api/sessions/{id}/recordings/{recording}/audio",
            get(audio),
        )
}

async fn list_recordings(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
) -> Result<Json<Vec<RecordingSummary>>, ApiError> {
    session_id(&id)?;
    let mut connection = state.connection().await?;
    Ok(Json(RecordingStore::list(&mut connection, &id).await?))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartRecording {
    content_type: String,
    synthetic_only: bool,
}

async fn create_recording(
    State(state): State<Arc<ApiState>>,
    Path(id): Path<String>,
    Input(body): Input<StartRecording>,
) -> Result<(StatusCode, Json<RecordingSummary>), ApiError> {
    session_id(&id)?;
    text(&body.content_type, 100, false)?;
    if !body.synthetic_only {
        return Err(ApiError::invalid("Only synthetic recordings are accepted."));
    }
    if !state.recording_enabled {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "Synthetic recording is disabled.",
        ));
    }
    let mut connection = state.connection().await?;
    let summary = RecordingStore::create(
        &mut connection,
        &id,
        &body.content_type,
        &mut HttpTimeline::start()?,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(summary)))
}

async fn append_recording(
    State(state): State<Arc<ApiState>>,
    Path((id, recording, sequence)): Path<(String, String, String)>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<Json<RecordingSummary>, ApiError> {
    session_id(&id)?;
    text(&recording, 200, false)?;
    let sequence = sequence
        .parse::<i32>()
        .map_err(|_| ApiError::from(StoreError::from(RecordingError::Sequence)))?;
    if !headers
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.eq_ignore_ascii_case("application/octet-stream"))
    {
        return Err(ApiError::invalid("An audio byte chunk is required."));
    }
    let body = body.map_err(|error| {
        ApiError::new(
            error.status(),
            "Could not read the recording chunk (limit: 1 MiB).",
        )
    })?;
    let mut connection = state.connection().await?;
    Ok(Json(
        RecordingStore::append(&mut connection, &id, &recording, sequence, &body).await?,
    ))
}

async fn complete_recording(
    State(state): State<Arc<ApiState>>,
    Path((id, recording)): Path<(String, String)>,
) -> Result<Json<RecordingSummary>, ApiError> {
    session_id(&id)?;
    text(&recording, 200, false)?;
    let mut connection = state.connection().await?;
    Ok(Json(
        RecordingStore::complete(
            &mut connection,
            &id,
            &recording,
            &mut HttpTimeline::start()?,
        )
        .await?,
    ))
}

async fn audio(
    State(state): State<Arc<ApiState>>,
    Path((id, recording)): Path<(String, String)>,
) -> Result<Response, ApiError> {
    session_id(&id)?;
    text(&recording, 200, false)?;
    let mut connection = state.connection().await?;
    let (summary, bytes) = RecordingStore::audio(&mut connection, &id, &recording).await?;
    Ok((
        [
            (header::CONTENT_TYPE, summary.content_type()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        bytes,
    )
        .into_response())
}
