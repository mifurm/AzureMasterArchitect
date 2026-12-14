const NOTIFICATIONS: u32 = 2_652_550;
pub const NOT_112_BUSINESS: u32 = 505_000;
pub const ANSWER_SECONDS: [u32; 3] = [6, 5, 10];
pub const ANSWERED_WITHIN_30_SECONDS: [u32; 3] = [98, 99, 95];
pub const NOTIFICATIONS_PER_DUTY_FTE: u32 = 5_330;
pub const NOTIFICATIONS_PER_DUTY_FTE_TARGET: u32 = 6_100;
pub const COST_PER_NOTIFICATION: f64 = 27.4;
pub const COST_PER_NOTIFICATION_CAP: f64 = 25.4;
pub const UTILISATION_PERCENT: f64 = 96.7;
pub const UTILISATION_BY_CENTRE_PERCENT: [f64; 2] = [92.9, 103.1];
pub const ATTRITION_PERCENT: f64 = 5.9;
pub const FORWARDED_AS_TASK_PERCENT: u32 = 52;
pub const INTERPRETED_CALLS: u32 = 1_844;
pub const INTERPRETED_CALLS_PREVIOUS: u32 = 1_469;
pub const INTERPRETED_LANGUAGES: u32 = 41;
pub const INTERPRETED_BY_LANGUAGE: [(&str, u32); 3] =
    [("Russian", 710), ("Ukrainian", 594), ("Arabic", 214)];
pub const EMERGENCY_TEXT_MESSAGES: u32 = 23_900;
pub const EMERGENCY_TEXT_MESSAGES_PREVIOUS: u32 = 7_390;
pub const UNNECESSARY_ECALL_PERCENT: u32 = 80;
pub const MIDSUMMER_NOTIFICATIONS: u32 = 28_115;
pub const NOTIFICATIONS_PER_OPERATOR_HOUR: f64 = 7.3;
pub const NOTIFICATIONS_PER_OPERATOR_HOUR_PREVIOUS: f64 = 7.6;

pub const SOURCES: [(&str, &str); 9] = [
    ("Ministry of the Interior: 2026–2029 performance agreement", "https://intermin.fi/documents/1410869/254199139/H%C3%84KE%20tulossopimus%202026-2029.pdf/948ce4fb-e0a2-d97c-fb32-cd8167741c44/H%C3%84KE%20tulossopimus%202026-2029.pdf?t=1768227281094"),
    ("Emergency Response Centre Agency: 2025 financial statements", "https://112.fi/tilinpaatos-2025"),
    ("112.fi: 2025 statistics", "https://112.fi/-/hatailmoitusten-maara-alhaisimmillaan"),
    ("112.fi: H1 2026 statistics", "https://112.fi/-/hatatekstiviestien-maara-kasvoi"),
    ("Ministry of Finance: 2027 budget proposal", "https://budjetti.vm.fi/indox/sisalto.jsp?lang=fi&maindoc=/2027/tae/hallituksenEsitys/hallituksenEsitys.xml&id=/2027/tae/hallituksenEsitys/YksityiskohtaisetPerustelut/26/30/02/02.html"),
    ("112.fi: language service", "https://112.fi/ekasikirja-palvelu-eri-kielilla"),
    ("112.fi: eCall", "https://112.fi/-/ecall-hatapuhelujarjestelma-estaa-liikennekuolemia-aiheettomat-ilmoitukset-kuormittavat-hatakeskuksia"),
    ("Finnish Government: real-time text deadline", "https://valtioneuvosto.fi/en/-/1410869/real-time-text-for-emergency-notifications-to-be-deployed-by-june-2027"),
    ("European Parliament: Digital Omnibus on AI", "https://www.europarl.europa.eu/legislative-train/package-digital-package/file/digital-omnibus-on-ai"),
];

pub fn throughput_uplift_needed_percent() -> f64 {
    growth_percent(
        f64::from(NOTIFICATIONS_PER_DUTY_FTE_TARGET),
        f64::from(NOTIFICATIONS_PER_DUTY_FTE),
    )
}

pub fn throughput_uplift_from_handling_reduction_percent(reduction: f64) -> Option<f64> {
    (0.0..1.0)
        .contains(&reduction)
        .then(|| (1.0 / (1.0 - reduction) - 1.0) * 100.0)
}

pub fn cost_over_cap_percent() -> f64 {
    growth_percent(COST_PER_NOTIFICATION, COST_PER_NOTIFICATION_CAP)
}

pub fn not_belonging_share_percent() -> f64 {
    share_percent(NOT_112_BUSINESS, NOTIFICATIONS)
}

pub fn interpreted_calls_growth_percent() -> f64 {
    growth_percent(
        f64::from(INTERPRETED_CALLS),
        f64::from(INTERPRETED_CALLS_PREVIOUS),
    )
}

pub fn interpreted_language_share_percent(calls: u32) -> f64 {
    share_percent(calls, INTERPRETED_CALLS)
}

fn growth_percent(value: f64, baseline: f64) -> f64 {
    (value / baseline - 1.0) * 100.0
}

fn share_percent(part: u32, total: u32) -> f64 {
    f64::from(part) / f64::from(total) * 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steering_arithmetic_matches_displayed_typescript_figures() {
        assert_eq!(format!("{:.1}", throughput_uplift_needed_percent()), "14.4");
        assert_eq!(format!("{:.1}", cost_over_cap_percent()), "7.9");
        assert_eq!(format!("{:.0}", not_belonging_share_percent()), "19");
        assert_eq!(format!("{:.0}", interpreted_calls_growth_percent()), "26");
        assert_eq!(
            format!("{:.1}", interpreted_language_share_percent(594)),
            "32.2"
        );
    }

    #[test]
    fn handling_reduction_must_be_less_than_all_handling_time() {
        assert_eq!(
            throughput_uplift_from_handling_reduction_percent(0.0),
            Some(0.0)
        );
        let uplift = throughput_uplift_from_handling_reduction_percent(0.15).unwrap();
        assert_eq!(format!("{uplift:.1}"), "17.6");
        for invalid in [-0.01, 1.0, f64::INFINITY, f64::NAN] {
            assert_eq!(
                throughput_uplift_from_handling_reduction_percent(invalid),
                None
            );
        }
    }
}
