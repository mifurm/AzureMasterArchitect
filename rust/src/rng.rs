const DEFAULT_SEED: u32 = 0x9e37_79b9;

fn hash_string(text: &str) -> u32 {
    text.encode_utf16().fold(2_166_136_261_u32, |hash, unit| {
        (hash ^ u32::from(unit)).wrapping_mul(16_777_619)
    })
}

#[derive(Clone, Debug)]
pub struct Rng {
    state: u32,
}

impl Rng {
    pub fn from_u32(seed: u32) -> Self {
        Self {
            state: if seed == 0 { DEFAULT_SEED } else { seed },
        }
    }

    pub fn from_string(seed: &str) -> Self {
        Self::from_u32(hash_string(seed))
    }

    pub fn next_f64(&mut self) -> f64 {
        self.state = self.state.wrapping_add(0x6d2b_79f5);
        let mut value = self.state;
        value = (value ^ (value >> 15)).wrapping_mul(value | 1);
        value ^= value.wrapping_add((value ^ (value >> 7)).wrapping_mul(value | 61));
        f64::from(value ^ (value >> 14)) / 4_294_967_296.0
    }

    pub fn int(&mut self, min: i32, max: i32) -> i32 {
        assert!(min <= max, "minimum must not exceed maximum");
        let width = i64::from(max) - i64::from(min) + 1;
        (i64::from(min) + (self.next_f64() * width as f64).floor() as i64) as i32
    }

    pub fn chance(&mut self, probability: f64) -> bool {
        self.next_f64() < probability
    }

    pub fn pick<'a, T>(&mut self, items: &'a [T]) -> Option<&'a T> {
        let index = (self.next_f64() * items.len() as f64).floor() as usize;
        items.get(index)
    }

    pub fn normal(&mut self) -> f64 {
        let u = self.next_f64().max(1e-12);
        let v = self.next_f64();
        (-2.0 * u.ln()).sqrt() * (2.0 * std::f64::consts::PI * v).cos()
    }

    pub fn exponential(&mut self, mean: f64) -> f64 {
        -mean * (1.0 - self.next_f64()).max(1e-12).ln()
    }

    pub fn lognormal(&mut self, mean: f64, cv: f64) -> f64 {
        let sigma2 = (1.0 + cv * cv).ln();
        let mu = mean.ln() - sigma2 / 2.0;
        (mu + sigma2.sqrt() * self.normal()).exp()
    }

    pub fn triangular(&mut self, min: f64, mode: f64, max: f64) -> f64 {
        let u = self.next_f64();
        let split = (mode - min) / (max - min);
        if u < split {
            min + (u * (max - min) * (mode - min)).sqrt()
        } else {
            max - ((1.0 - u) * (max - min) * (max - mode)).sqrt()
        }
    }

    pub fn fork(&self, label: &str) -> Self {
        Self::from_string(&format!("{}:{label}", self.state))
    }
}

#[derive(Debug, PartialEq)]
pub struct Interval {
    pub low: f64,
    pub high: f64,
    pub value: f64,
}

pub fn wilson_interval(successes: f64, total: f64, z: f64) -> Interval {
    if total <= 0.0 {
        return Interval {
            low: 0.0,
            high: 0.0,
            value: 0.0,
        };
    }
    let p = successes / total;
    let z2 = z * z;
    let denominator = 1.0 + z2 / total;
    let centre = (p + z2 / (2.0 * total)) / denominator;
    let margin = z * ((p * (1.0 - p)) / total + z2 / (4.0 * total * total)).sqrt() / denominator;
    let low = centre - margin;
    let high = centre + margin;
    Interval {
        value: p,
        low: if low.is_nan() { low } else { low.max(0.0) },
        high: if high.is_nan() { high } else { high.min(1.0) },
    }
}

pub fn percentile(values: &[f64], p: f64) -> f64 {
    if values.is_empty() {
        return f64::NAN;
    }
    assert!(
        (0.0..=100.0).contains(&p),
        "percentile must be between 0 and 100"
    );
    let mut sorted = values.to_vec();
    sorted.sort_by(f64::total_cmp);
    let rank = (p / 100.0) * (sorted.len() - 1) as f64;
    let low = rank.floor() as usize;
    let high = rank.ceil() as usize;
    sorted[low] + (sorted[high] - sorted[low]) * (rank - low as f64)
}

pub fn mean(values: &[f64]) -> f64 {
    if values.is_empty() {
        f64::NAN
    } else {
        values.iter().sum::<f64>() / values.len() as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(actual: f64, expected: f64) {
        assert!((actual - expected).abs() < 1e-10, "{actual} != {expected}");
    }

    #[test]
    fn seeded_streams_and_forks_match_typescript_including_utf16() {
        let cases = [
            (
                Rng::from_u32(0),
                [
                    0.3588899802416563,
                    0.10590326134115458,
                    0.675290479324758,
                    0.9179345588199794,
                    0.10157715040259063,
                ],
                0.025618218816816807,
            ),
            (
                Rng::from_u32(42),
                [
                    0.6011037519201636,
                    0.44829055899754167,
                    0.8524657934904099,
                    0.6697340414393693,
                    0.17481389874592423,
                ],
                0.6153765509370714,
            ),
            (
                Rng::from_string("hello"),
                [
                    0.6311965801287442,
                    0.7983490515034646,
                    0.30862852558493614,
                    0.45389872160740197,
                    0.04941447009332478,
                ],
                0.9373360779136419,
            ),
            (
                Rng::from_string("Sámi 🧭"),
                [
                    0.1602217962499708,
                    0.008203321136534214,
                    0.3707197578623891,
                    0.18045168928802013,
                    0.6888339340221137,
                ],
                0.9747228571213782,
            ),
        ];
        for (mut rng, expected, fork) in cases {
            for value in expected {
                assert_eq!(rng.next_f64(), value);
            }
            assert_eq!(rng.fork("left").next_f64(), fork);
        }
    }

    #[test]
    fn distributions_and_statistics_match_typescript() {
        let mut rng = Rng::from_u32(7);
        assert_eq!(rng.int(-3, 4), -3);
        assert!(rng.chance(0.4));
        close(rng.normal(), -0.06805135650735404);
        close(rng.exponential(5.0), 3.684923466486933);
        close(rng.lognormal(300.0, 0.5), 144.28185027488323);
        close(rng.triangular(10.0, 20.0, 40.0), 18.483958732518893);
        let interval = wilson_interval(95.0, 100.0, 1.96);
        close(interval.low, 0.8882480347279118);
        close(interval.high, 0.9784566385436864);
        assert_eq!(interval.value, 0.95);
        assert_eq!(
            wilson_interval(0.0, 0.0, 1.96),
            Interval {
                low: 0.0,
                high: 0.0,
                value: 0.0
            }
        );
        assert!(wilson_interval(200.0, 100.0, 1.96).low.is_nan());
        assert_eq!(percentile(&[4.0, 1.0, 3.0, 2.0], 25.0), 1.75);
        assert_eq!(mean(&[4.0, 1.0, 3.0, 2.0]), 2.5);
        assert!(percentile(&[], 50.0).is_nan());
        assert!(mean(&[]).is_nan());
    }

    #[test]
    fn picking_empty_still_advances_the_stream() {
        let mut rng = Rng::from_u32(42);
        assert_eq!(rng.pick::<i32>(&[]), None);
        assert_eq!(rng.next_f64(), 0.44829055899754167);
    }
}
