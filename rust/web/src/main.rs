#![forbid(unsafe_code)]

mod auth;
mod numbers;
mod scenarios;
mod sessions;

use axum::{
    body::Bytes,
    http::{header, HeaderName, HeaderValue, StatusCode},
    response::{Html, IntoResponse, Redirect},
    routing::get,
    Json, Router,
};
use serde::Serialize;
use std::{net::Ipv4Addr, sync::Arc};
use time::{macros::format_description, OffsetDateTime};
use tokio::net::TcpListener;
use tower_http::set_header::SetResponseHeaderLayer;

#[derive(Serialize)]
struct Liveness {
    status: &'static str,
    service: &'static str,
    timestamp: String,
}

async fn live() -> impl IntoResponse {
    match iso_timestamp() {
        Ok(timestamp) => (
            [(header::CACHE_CONTROL, "no-store")],
            Json(Liveness {
                status: "ok",
                service: "northstar-112-poc",
                timestamp,
            }),
        )
            .into_response(),
        Err(error) => {
            eprintln!("Could not format liveness timestamp: {error}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

fn iso_timestamp() -> Result<String, time::error::Format> {
    let format =
        format_description!("[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:3]Z");
    OffsetDateTime::now_utc().format(format)
}

fn env_value(key: &str) -> Result<Option<String>, std::env::VarError> {
    match std::env::var(key) {
        Ok(value) => Ok(Some(value.trim().to_owned())),
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(error) => Err(error),
    }
}

fn bind_address() -> Result<Ipv4Addr, Box<dyn std::error::Error>> {
    match env_value("HOST")?.as_deref() {
        None | Some("127.0.0.1") => Ok(Ipv4Addr::LOCALHOST),
        Some("0.0.0.0") => Ok(Ipv4Addr::UNSPECIFIED),
        Some(_) => Err("HOST must be 127.0.0.1 or 0.0.0.0.".into()),
    }
}

fn app(
    page: Bytes,
    catalogue: Arc<northstar_domain::scenarios::Catalogue>,
    session_routes: Router,
) -> Router {
    Router::new()
        .route("/", get(|| async { Redirect::temporary("/showcase/your-numbers") }))
        .route("/api/health/live", get(live))
        .route("/showcase/your-numbers", get(move || async { Html(page) }))
        .route(
            "/numbers.css",
            get(|| async { ([(header::CONTENT_TYPE, "text/css; charset=utf-8")], include_str!("../assets/numbers.css")) }),
        )
        .merge(scenarios::routes(catalogue))
        .merge(session_routes)
        .layer(SetResponseHeaderLayer::if_not_present(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static(
                "default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
            ),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("referrer-policy"),
            HeaderValue::from_static("no-referrer"),
        ))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let port = match std::env::var("PORT") {
        Ok(value) => value.parse::<u16>()?,
        Err(std::env::VarError::NotPresent) => 3102,
        Err(error) => return Err(error.into()),
    };
    let page = numbers::render()?;
    let catalogue = Arc::new(northstar_domain::scenarios::Catalogue::load()?);
    let listener = TcpListener::bind((bind_address()?, port)).await?;
    let sessions = sessions::configure(Arc::clone(&catalogue), listener.local_addr()?)?;
    eprintln!("Northstar Rust preview: http://{}", listener.local_addr()?);
    axum::serve(listener, app(page, catalogue, sessions)).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::{to_bytes, Body},
        http::Request,
    };
    use time::format_description::well_known::Rfc3339;
    use tower::ServiceExt;

    async fn get(path: &str) -> axum::response::Response {
        app(
            numbers::render().unwrap(),
            Arc::new(northstar_domain::scenarios::Catalogue::load().unwrap()),
            Router::new(),
        )
        .oneshot(Request::builder().uri(path).body(Body::empty()).unwrap())
        .await
        .unwrap()
    }

    #[tokio::test]
    async fn liveness_preserves_json_contract_without_dependencies() {
        let response = get("/api/health/live").await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
        let body = to_bytes(response.into_body(), 4096).await.unwrap();
        let payload: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(payload["status"], "ok");
        assert_eq!(payload["service"], "northstar-112-poc");
        let timestamp = payload["timestamp"].as_str().unwrap();
        assert_eq!(timestamp.len(), 24);
        assert!(timestamp.ends_with('Z'));
        assert!(OffsetDateTime::parse(timestamp, &Rfc3339).is_ok());
        assert_eq!(get("/api/health").await.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn numbers_are_cited_and_readable_without_browser_scripts() {
        let response = get("/showcase/your-numbers").await;
        assert_eq!(response.status(), StatusCode::OK);
        assert!(response.headers()[header::CONTENT_SECURITY_POLICY]
            .to_str()
            .unwrap()
            .starts_with("default-src 'none'; style-src 'self'"));
        let body = to_bytes(response.into_body(), 16_384).await.unwrap();
        let html = std::str::from_utf8(&body).unwrap();
        for expected in [
            "<main>",
            "5,330",
            "6,100",
            "+17.6%",
            "MODELLED",
            "https://112.fi/tilinpaatos-2025",
        ] {
            assert!(html.contains(expected), "missing {expected}");
        }
        assert!(!html.contains("<script"));
        let stylesheet = get("/numbers.css").await;
        assert_eq!(stylesheet.status(), StatusCode::OK);
        assert_eq!(
            stylesheet.headers()[header::CONTENT_TYPE],
            "text/css; charset=utf-8"
        );
    }

    #[tokio::test]
    async fn synthetic_replay_is_read_only_and_marks_original_language() {
        assert_eq!(
            get("/scenarios?page=0").await.status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(
            get("/scenarios?page=52").await.status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(
            get("/api/scenarios/missing").await.status(),
            StatusCode::NOT_FOUND
        );
        let response = get("/scenarios/expanded-1000").await;
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), 32_768).await.unwrap();
        let html = std::str::from_utf8(&body).unwrap();
        assert!(html.contains("SYNTHETIC TRANSCRIPT"));
        assert!(html.contains("lang=\"se\" dir=\"auto\""));
        assert!(!html.contains("<form"));
        assert_eq!(get("/api/sessions").await.status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn preview_binds_to_loopback_unless_explicitly_configured() {
        if std::env::var_os("HOST").is_none() {
            assert_eq!(bind_address().unwrap(), Ipv4Addr::LOCALHOST);
        }
    }
}
