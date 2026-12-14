use crate::{env_value, sessions::ApiError};
use axum::http::{header, HeaderMap, StatusCode};
use jsonwebtoken::{
    decode, decode_header,
    jwk::{AlgorithmParameters, Jwk, JwkSet, KeyAlgorithm, KeyOperations, PublicKeyUse},
    Algorithm, DecodingKey, Validation,
};
use reqwest::{Client, Url};
use serde_json::Value;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

const JWKS_MAX_BYTES: usize = 256 * 1024;
const JWKS_TTL: Duration = Duration::from_secs(600);
const JWKS_COOLDOWN: Duration = Duration::from_secs(30);
const OPERATIONAL_ROLES: [&str; 3] = ["operator", "dispatcher", "supervisor"];

pub struct Identity {
    roles: Vec<String>,
}

impl Identity {
    pub fn require(&self, role: &str) -> Result<(), ApiError> {
        if self.roles.iter().any(|granted| granted == role) {
            return Ok(());
        }
        Err(ApiError::new(
            StatusCode::FORBIDDEN,
            format!("Authenticated identity is not authorized for the {role} role."),
        ))
    }

    fn require_operational(&self) -> Result<(), ApiError> {
        if self
            .roles
            .iter()
            .any(|role| OPERATIONAL_ROLES.contains(&role.as_str()))
        {
            return Ok(());
        }
        Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "This action requires an operator, dispatcher, or supervisor role.",
        ))
    }
}

pub enum Auth {
    Development(DecodingKey),
    Oidc(Box<Oidc>),
}

impl Auth {
    pub fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        if env_value("AUTH_REQUIRE")?.as_deref() != Some("true") {
            return Err("Scripted session APIs require AUTH_REQUIRE=true.".into());
        }
        let dev = env_value("AUTH_DEV_TOKENS")?.as_deref() == Some("true");
        let issuer = env_value("AUTH_OIDC_ISSUER")?.filter(|value| !value.is_empty());
        let audience = env_value("AUTH_OIDC_AUDIENCE")?.filter(|value| !value.is_empty());
        let jwks = env_value("AUTH_OIDC_JWKS_URI")?.filter(|value| !value.is_empty());
        match (dev, issuer, audience, jwks) {
            (true, None, None, None) => {
                let secret = env_value("AUTH_DEV_HMAC_SECRET")?
                    .filter(|value| value.encode_utf16().count() >= 32)
                    .ok_or("AUTH_DEV_HMAC_SECRET must contain at least 32 characters.")?;
                Ok(Self::Development(DecodingKey::from_secret(secret.as_bytes())?))
            }
            (false, Some(issuer), Some(audience), Some(jwks)) => {
                let issuer_url = Url::parse(&issuer)?;
                let jwks_url = Url::parse(&jwks)?;
                for url in [&issuer_url, &jwks_url] {
                    if url.scheme() != "https" || url.host().is_none() || !url.username().is_empty()
                        || url.password().is_some() || url.fragment().is_some()
                    {
                        return Err("OIDC issuer and JWKS URLs must use HTTPS without credentials or fragments.".into());
                    }
                }
                let claim = env_value("AUTH_OIDC_ROLES_CLAIM")?.filter(|value| !value.is_empty())
                    .unwrap_or_else(|| "roles".to_owned());
                let client = Client::builder()
                    .redirect(reqwest::redirect::Policy::none())
                    .timeout(Duration::from_secs(5))
                    .build()?;
                let mut validation = required_claims(Algorithm::RS256);
                validation.set_issuer(&[issuer]);
                validation.set_audience(&[audience]);
                validation.required_spec_claims.extend(["iss".to_owned(), "aud".to_owned()]);
                Ok(Self::Oidc(Box::new(Oidc {
                    client, jwks_url, validation, claim, cache: Mutex::new(Cache::default())
                })))
            }
            _ => Err("Configure either AUTH_DEV_TOKENS=true or the complete Entra issuer, audience, and JWKS URI, never both.".into()),
        }
    }

    pub async fn identity(&self, headers: &HeaderMap) -> Result<Identity, ApiError> {
        let values = headers.get_all(header::AUTHORIZATION);
        let mut values = values.iter();
        let header = values.next().and_then(|value| value.to_str().ok());
        let token = header.and_then(|value| {
            let (scheme, token) = value.split_once(char::is_whitespace)?;
            let token = token.trim_start();
            (scheme.eq_ignore_ascii_case("Bearer")
                && !token.is_empty()
                && token.len() <= 16_384
                && !token.contains(char::is_whitespace))
            .then_some(token)
        });
        let Some(token) = token.filter(|_| values.next().is_none()) else {
            return Err(ApiError::new(
                StatusCode::UNAUTHORIZED,
                "Authentication required. Provide an Authorization: Bearer token.",
            ));
        };
        let (claims, roles_claim) = match self {
            Self::Development(key) => {
                let validation = required_claims(Algorithm::HS256);
                let claims = decode::<Value>(token, key, &validation)
                    .map_err(|_| unauthorized())?
                    .claims;
                if claims["dev"] != true {
                    return Err(ApiError::new(
                        StatusCode::UNAUTHORIZED,
                        "Development token is missing the required dev claim.",
                    ));
                }
                (claims, "roles")
            }
            Self::Oidc(oidc) => (oidc.verify(token).await?, oidc.claim.as_str()),
        };
        if !claims["sub"]
            .as_str()
            .is_some_and(|subject| !subject.is_empty())
        {
            return Err(ApiError::new(
                StatusCode::UNAUTHORIZED,
                "Authentication token is missing a subject.",
            ));
        }
        let roles = claims[roles_claim]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .map(str::to_owned)
            .collect();
        let identity = Identity { roles };
        identity.require_operational()?;
        Ok(identity)
    }
}

fn required_claims(algorithm: Algorithm) -> Validation {
    let mut validation = Validation::new(algorithm);
    validation.set_required_spec_claims(&["exp", "sub"]);
    validation.validate_nbf = true;
    validation.leeway = 0;
    validation
}

fn unauthorized() -> ApiError {
    ApiError::new(
        StatusCode::UNAUTHORIZED,
        "Invalid or expired authentication token.",
    )
}

pub struct Oidc {
    client: Client,
    jwks_url: Url,
    validation: Validation,
    claim: String,
    cache: Mutex<Cache>,
}

#[derive(Default)]
struct Cache {
    keys: Option<(Instant, JwkSet)>,
    last_attempt: Option<Instant>,
    refresh_failed: bool,
}

impl Cache {
    fn key(&self, kid: &str) -> Option<&Jwk> {
        let (loaded, set) = self.keys.as_ref()?;
        if loaded.elapsed() >= JWKS_TTL {
            return None;
        }
        let mut matches = set
            .keys
            .iter()
            .filter(|key| key.common.key_id.as_deref() == Some(kid));
        let key = matches.next()?;
        if matches.next().is_some()
            || !matches!(key.algorithm, AlgorithmParameters::RSA(_))
            || key
                .common
                .public_key_use
                .as_ref()
                .is_some_and(|usage| *usage != PublicKeyUse::Signature)
            || key
                .common
                .key_operations
                .as_ref()
                .is_some_and(|ops| !ops.contains(&KeyOperations::Verify))
            || key
                .common
                .key_algorithm
                .is_some_and(|alg| alg != KeyAlgorithm::RS256)
        {
            return None;
        }
        Some(key)
    }
}

impl Oidc {
    async fn verify(&self, token: &str) -> Result<Value, ApiError> {
        let header = decode_header(token).map_err(|_| unauthorized())?;
        let kid = header
            .kid
            .as_deref()
            .filter(|kid| !kid.is_empty() && kid.len() <= 256)
            .ok_or_else(unauthorized)?;
        if header.alg != Algorithm::RS256 {
            return Err(unauthorized());
        }
        let key = {
            let mut cache = self.cache.lock().await;
            if cache.key(kid).is_none()
                && !cache
                    .last_attempt
                    .is_some_and(|attempt| attempt.elapsed() < JWKS_COOLDOWN)
            {
                cache.last_attempt = Some(Instant::now());
                match self.fetch().await {
                    Ok(keys) => {
                        cache.keys = Some((Instant::now(), keys));
                        cache.refresh_failed = false;
                    }
                    Err(error) => {
                        eprintln!("Could not refresh the configured OIDC signing keys: {error}");
                        cache.refresh_failed = true;
                    }
                }
            }
            let key = cache.key(kid).ok_or_else(|| {
                if cache.refresh_failed {
                    ApiError::new(
                        StatusCode::SERVICE_UNAVAILABLE,
                        "Could not verify the identity provider's signing keys.",
                    )
                } else {
                    unauthorized()
                }
            })?;
            DecodingKey::from_jwk(key).map_err(|_| unauthorized())?
        };
        decode::<Value>(token, &key, &self.validation)
            .map(|result| result.claims)
            .map_err(|_| unauthorized())
    }

    async fn fetch(&self) -> Result<JwkSet, Box<dyn std::error::Error + Send + Sync>> {
        let mut response = self.client.get(self.jwks_url.clone()).send().await?;
        if !response.status().is_success() {
            return Err(format!("Signing key endpoint returned HTTP {}", response.status()).into());
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await? {
            if bytes.len() + chunk.len() > JWKS_MAX_BYTES {
                return Err("Signing key response exceeded the size limit.".into());
            }
            bytes.extend_from_slice(&chunk);
        }
        Ok(serde_json::from_slice(&bytes)?)
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use axum::response::IntoResponse;
    use serde_json::json;

    pub(crate) fn development_auth() -> (Auth, jsonwebtoken::EncodingKey) {
        let secret = uuid::Uuid::new_v4().simple().to_string();
        (
            Auth::Development(DecodingKey::from_secret(secret.as_bytes()).unwrap()),
            jsonwebtoken::EncodingKey::from_secret(secret.as_bytes()).unwrap(),
        )
    }

    pub(crate) fn token(key: &jsonwebtoken::EncodingKey, roles: &[&str]) -> String {
        sign(
            key,
            json!({
                "sub": "synthetic-operator",
                "exp": time::OffsetDateTime::now_utc().unix_timestamp() + 60,
                "roles": roles,
                "dev": true,
            }),
        )
    }

    fn sign(key: &jsonwebtoken::EncodingKey, claims: Value) -> String {
        jsonwebtoken::encode(&jsonwebtoken::Header::new(Algorithm::HS256), &claims, key).unwrap()
    }

    #[tokio::test]
    async fn development_tokens_require_signature_expiry_and_exact_roles() {
        let (auth, key) = development_auth();
        let (_, other_key) = development_auth();
        let valid = token(&key, &["operator"]);
        let scenarios = [
            (
                sign(
                    &key,
                    json!({"sub": "test", "exp": 1, "roles": ["operator"], "dev": true}),
                ),
                StatusCode::UNAUTHORIZED,
            ),
            (token(&other_key, &["operator"]), StatusCode::UNAUTHORIZED),
            (token(&key, &["observer"]), StatusCode::FORBIDDEN),
            (
                sign(
                    &key,
                    json!({"sub": "test", "exp": time::OffsetDateTime::now_utc().unix_timestamp() + 60, "roles": ["operator"]}),
                ),
                StatusCode::UNAUTHORIZED,
            ),
        ];
        let mut headers = HeaderMap::new();
        for (token, status) in scenarios {
            headers.insert(
                header::AUTHORIZATION,
                format!("Bearer {token}").parse().unwrap(),
            );
            assert_eq!(
                auth.identity(&headers)
                    .await
                    .err()
                    .map(|error| error.into_response().status()),
                Some(status)
            );
        }
        let bearer = format!("Bearer {valid}");
        headers.insert(header::AUTHORIZATION, bearer.parse().unwrap());
        let identity = auth.identity(&headers).await.ok().unwrap();
        assert!(identity.require("operator").is_ok());
        assert_eq!(
            identity
                .require("supervisor")
                .err()
                .unwrap()
                .into_response()
                .status(),
            StatusCode::FORBIDDEN
        );
        headers.append(header::AUTHORIZATION, bearer.parse().unwrap());
        assert_eq!(
            auth.identity(&headers)
                .await
                .err()
                .unwrap()
                .into_response()
                .status(),
            StatusCode::UNAUTHORIZED
        );
    }

    #[test]
    fn oidc_key_cache_rejects_ambiguous_unsuitable_and_expired_keys() {
        let jwk = |id: &str, usage: &str| {
            serde_json::from_value::<Jwk>(json!({
                "kty": "RSA", "kid": id, "n": "AQAB", "e": "AQAB",
                "alg": "RS256", "use": usage
            }))
            .unwrap()
        };
        let now = Instant::now();
        let set = JwkSet {
            keys: vec![
                jwk("signer", "sig"),
                jwk("duplicate", "sig"),
                jwk("duplicate", "sig"),
                jwk("encrypt", "enc"),
            ],
        };
        let cache = Cache {
            keys: Some((now, set.clone())),
            ..Cache::default()
        };
        assert!(cache.key("signer").is_some());
        for id in ["missing", "duplicate", "encrypt"] {
            assert!(cache.key(id).is_none());
        }
        let cache = Cache {
            keys: Some((now - JWKS_TTL, set)),
            ..Cache::default()
        };
        assert!(cache.key("signer").is_none());
    }
}
