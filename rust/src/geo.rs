pub type LatLon = [f64; 2];

const EARTH_RADIUS_METERS: f64 = 6_371_000.0;
const METERS_PER_DEGREE_LAT: f64 = 111_320.0;

pub fn haversine_meters(a: LatLon, b: LatLon) -> f64 {
    let d_lat = (b[0] - a[0]).to_radians();
    let d_lon = (b[1] - a[1]).to_radians();
    let h = (d_lat / 2.0).sin().powi(2)
        + a[0].to_radians().cos() * b[0].to_radians().cos() * (d_lon / 2.0).sin().powi(2);
    let root = h.sqrt();
    let clamped = if root.is_nan() { root } else { root.min(1.0) };
    2.0 * EARTH_RADIUS_METERS * clamped.asin()
}

pub fn offset_point(origin: LatLon, east_meters: f64, north_meters: f64) -> LatLon {
    [
        origin[0] + north_meters / METERS_PER_DEGREE_LAT,
        origin[1] + east_meters / (METERS_PER_DEGREE_LAT * origin[0].to_radians().cos()),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(actual: f64, expected: f64, tolerance: f64) {
        assert!(
            (actual - expected).abs() < tolerance,
            "{actual} != {expected}"
        );
    }

    #[test]
    fn distances_and_offsets_match_typescript() {
        let origin = [60.17, 24.94];
        let moved = offset_point(origin, 300.0, 400.0);
        close(moved[0], 60.173593244699966, 1e-12);
        close(moved[1], 24.945417733118944, 1e-12);
        close(haversine_meters(origin, moved), 499.4283933590558, 1e-6);
        close(
            haversine_meters(origin, [65.01, 25.47]),
            538861.8952102329,
            1e-6,
        );
        close(
            haversine_meters([0.0, 0.0], [0.0, 180.0]),
            20015086.79602057,
            1e-6,
        );
        assert_eq!(haversine_meters(origin, origin), 0.0);
        assert!(haversine_meters([f64::NAN, 0.0], origin).is_nan());
    }
}
