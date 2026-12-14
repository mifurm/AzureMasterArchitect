use askama::Template;
use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::{Html, IntoResponse, Response},
    routing::get,
    Json, Router,
};
use northstar_domain::scenarios::{Catalogue, Scenario, Summary};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

const PER_PAGE: usize = 20;

pub fn routes(catalogue: Catalogue) -> Router {
    Router::new()
        .route("/api/scenarios", get(list))
        .route("/api/scenarios/{id}", get(detail))
        .route("/scenarios", get(browse))
        .route("/scenarios/{id}", get(replay))
        .with_state(Arc::new(catalogue))
}

#[derive(Serialize)]
struct NotFound {
    error: &'static str,
}

fn not_found() -> impl IntoResponse {
    (
        StatusCode::NOT_FOUND,
        Json(NotFound {
            error: "Scenario not found.",
        }),
    )
}

async fn list(State(catalogue): State<Arc<Catalogue>>) -> Response {
    Json(catalogue.summaries().collect::<Vec<_>>()).into_response()
}

async fn detail(State(catalogue): State<Arc<Catalogue>>, Path(id): Path<String>) -> Response {
    match catalogue.get(&id) {
        Some(scenario) => Json(scenario).into_response(),
        None => not_found().into_response(),
    }
}

#[derive(Deserialize)]
struct BrowseQuery {
    page: Option<usize>,
}

#[derive(Template)]
#[template(path = "scenario-list.html")]
struct ScenarioList<'a> {
    summaries: Vec<Summary<'a>>,
    page: usize,
    last_page: usize,
    previous_page: Option<usize>,
    next_page: Option<usize>,
}

#[derive(Template)]
#[template(path = "scenario-replay.html")]
struct Replay<'a> {
    scenario: &'a Scenario,
}

async fn browse(
    State(catalogue): State<Arc<Catalogue>>,
    Query(query): Query<BrowseQuery>,
) -> Response {
    let page = query.page.unwrap_or(1);
    let last_page = catalogue.summaries().len().div_ceil(PER_PAGE);
    if page == 0 || page > last_page {
        return (StatusCode::NOT_FOUND, "Scenario page not found.").into_response();
    }
    let summaries = catalogue
        .summaries()
        .skip((page - 1) * PER_PAGE)
        .take(PER_PAGE)
        .collect();
    render(ScenarioList {
        summaries,
        page,
        last_page,
        previous_page: (page > 1).then_some(page - 1),
        next_page: (page < last_page).then_some(page + 1),
    })
}

async fn replay(State(catalogue): State<Arc<Catalogue>>, Path(id): Path<String>) -> Response {
    let Some(scenario) = catalogue.get(&id) else {
        return (StatusCode::NOT_FOUND, "Scenario not found.").into_response();
    };
    render(Replay { scenario })
}

fn render(template: impl Template) -> Response {
    match template.render() {
        Ok(page) => Html(page).into_response(),
        Err(error) => {
            eprintln!("Could not render scenario page: {error}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}
