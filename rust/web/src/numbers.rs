use askama::Template;
use axum::body::Bytes;
use northstar_domain::baseline::*;

struct Stat {
    label: &'static str,
    value: String,
    detail: String,
}

#[derive(Template)]
#[template(path = "numbers.html")]
struct Numbers {
    stats: [Stat; 6],
    languages: [(&'static str, String, String); 3],
    interpreted_calls: String,
    interpreted_languages: u32,
    interpreted_growth: String,
    texts: String,
    text_growth: String,
    ecall_percent: u32,
    midsummer_notifications: String,
    notifications_per_hour: f64,
    notifications_per_hour_previous: f64,
    uplift_needed: String,
    modelled_uplift: String,
    sources: [(&'static str, &'static str); 9],
}

pub fn render() -> Result<Bytes, askama::Error> {
    let [answer, answer_h1, answer_target] = ANSWER_SECONDS;
    let [within, within_h1, within_target] = ANSWERED_WITHIN_30_SECONDS;
    let [utilisation_min, utilisation_max] = UTILISATION_BY_CENTRE_PERCENT;
    let uplift_needed = format!("{:.1}", throughput_uplift_needed_percent());
    let modelled_uplift = throughput_uplift_from_handling_reduction_percent(0.15)
        .expect("the showcase assumption is within the valid range");

    Numbers {
        stats: [
            Stat {
                label: "Mean answer time 2025",
                value: format!("{answer} s"),
                detail: format!("Target below {answer_target} s · H1 2026: {answer_h1} s"),
            },
            Stat {
                label: "Answered within 30 s",
                value: format!("{within}%"),
                detail: format!("Target {within_target}% · H1 2026: {within_h1}%"),
            },
            Stat {
                label: "Notifications per duty FTE",
                value: grouped(NOTIFICATIONS_PER_DUTY_FTE),
                detail: format!("Target {} · needs +{uplift_needed}%", grouped(NOTIFICATIONS_PER_DUTY_FTE_TARGET)),
            },
            Stat {
                label: "Cost per notification",
                value: format!("€{COST_PER_NOTIFICATION:.1}"),
                detail: format!("Cap €{COST_PER_NOTIFICATION_CAP:.1} · +{:.1}% over", cost_over_cap_percent()),
            },
            Stat {
                label: "Resource utilisation",
                value: format!("{UTILISATION_PERCENT}%"),
                detail: format!("{utilisation_min}–{utilisation_max}% across centres · attrition {ATTRITION_PERCENT}%"),
            },
            Stat {
                label: "Not 112 business",
                value: format!("{:.0}%", not_belonging_share_percent()),
                detail: format!("{} notifications · {FORWARDED_AS_TASK_PERCENT}% become a task", grouped(NOT_112_BUSINESS)),
            },
        ],
        languages: INTERPRETED_BY_LANGUAGE.map(|(name, calls)| {
            (name, grouped(calls), format!("{:.0}%", interpreted_language_share_percent(calls)))
        }),
        interpreted_calls: grouped(INTERPRETED_CALLS),
        interpreted_languages: INTERPRETED_LANGUAGES,
        interpreted_growth: format!("{:.0}", interpreted_calls_growth_percent()),
        texts: grouped(EMERGENCY_TEXT_MESSAGES),
        text_growth: format!("{:.1}", f64::from(EMERGENCY_TEXT_MESSAGES) / f64::from(EMERGENCY_TEXT_MESSAGES_PREVIOUS)),
        ecall_percent: UNNECESSARY_ECALL_PERCENT,
        midsummer_notifications: grouped(MIDSUMMER_NOTIFICATIONS),
        notifications_per_hour: NOTIFICATIONS_PER_OPERATOR_HOUR,
        notifications_per_hour_previous: NOTIFICATIONS_PER_OPERATOR_HOUR_PREVIOUS,
        uplift_needed,
        modelled_uplift: format!("{modelled_uplift:.1}"),
        sources: SOURCES,
    }
    .render()
    .map(Bytes::from)
}

fn grouped(value: u32) -> String {
    let digits = value.to_string();
    let mut result = String::new();
    for (index, digit) in digits.bytes().enumerate() {
        if index != 0 && (digits.len() - index).is_multiple_of(3) {
            result.push(',');
        }
        result.push(char::from(digit));
    }
    result
}
