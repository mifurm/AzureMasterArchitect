use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Metadata {
    pub id: String,
    pub title: String,
    pub short_title: String,
    pub description: String,
    pub kind: Kind,
    pub language: Language,
    pub tags: Vec<String>,
    pub expected_outcome: String,
    pub risk: Risk,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub required_capabilities: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub units_after_location: Option<Vec<Value>>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    Emergency,
    NonUrgent,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq, Hash)]
pub enum Language {
    Finnish,
    Swedish,
    English,
    Polish,
    #[serde(rename = "Sámi")]
    Sami,
    Russian,
    Ukrainian,
    Arabic,
    Unsupported,
}

impl Language {
    pub fn tag(self) -> &'static str {
        match self {
            Self::Finnish => "fi",
            Self::Swedish => "sv",
            Self::English => "en",
            Self::Polish => "pl",
            Self::Sami => "se",
            Self::Russian => "ru",
            Self::Ukrainian => "uk",
            Self::Arabic => "ar",
            Self::Unsupported => "und",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Risk {
    Standard,
    Elevated,
    Critical,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Scenario {
    #[serde(flatten)]
    pub metadata: Metadata,
    pub steps: Vec<Step>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct Step {
    pub id: String,
    pub label: String,
    pub transcript: Vec<Line>,
    pub events: Vec<Value>,
    #[serde(flatten)]
    pub evidence: HashMap<String, Value>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub id: String,
    pub at_seconds: f64,
    pub speaker: Speaker,
    pub original: String,
    pub language: Language,
    pub confidence: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translated: Option<String>,
    #[serde(flatten)]
    pub extra: HashMap<String, Value>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub enum Speaker {
    Caller,
    Operator,
    #[serde(rename = "Automated service")]
    AutomatedService,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Recipes {
    authored: Vec<Scenario>,
    seed_ids: Vec<String>,
    language_templates: HashMap<Language, Words>,
    complications: Vec<Complication>,
    operator_event: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Words {
    caller_opening: String,
    caller_final_request: String,
    operator_opening: String,
    operator_question: String,
    operator_readback: String,
    operator_check: String,
    operator_connection_check: String,
    operator_certainty_check: String,
    operator_close: String,
    caller_uncertain: String,
    caller_witness: String,
    caller_connection: String,
}

type Phrases = HashMap<Language, String>;

#[derive(Deserialize)]
struct Complication {
    label: String,
    primary: Phrases,
    followup: Phrases,
    correction: Phrases,
}

fn phrase(phrases: &Phrases, language: Language) -> Result<&str, String> {
    phrases
        .get(&language)
        .map(String::as_str)
        .ok_or_else(|| format!("Missing synthetic complication phrase for {language:?}"))
}

fn words(words: &HashMap<Language, Words>, language: Language) -> Result<&Words, String> {
    words
        .get(&language)
        .ok_or_else(|| format!("Missing synthetic language template for {language:?}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary<'a> {
    #[serde(flatten)]
    pub metadata: &'a Metadata,
    pub step_count: usize,
}

pub struct Catalogue {
    entries: Vec<Scenario>,
    ids: HashMap<String, usize>,
}

impl Catalogue {
    pub fn load() -> Result<Self, Box<dyn std::error::Error>> {
        let recipes: Recipes = serde_json::from_str(include_str!("../scenario-catalogue.json"))?;
        let expanded = recipes.expand()?;
        let entries = recipes
            .authored
            .into_iter()
            .chain(expanded)
            .collect::<Vec<_>>();
        let mut ids = HashMap::with_capacity(entries.len());
        for (index, scenario) in entries.iter().enumerate() {
            if ids.insert(scenario.metadata.id.clone(), index).is_some() {
                return Err(
                    format!("Duplicate synthetic scenario ID: {}", scenario.metadata.id).into(),
                );
            }
        }
        Ok(Self { entries, ids })
    }

    pub fn summaries(&self) -> impl ExactSizeIterator<Item = Summary<'_>> {
        self.entries.iter().map(|scenario| Summary {
            metadata: &scenario.metadata,
            step_count: scenario.steps.len(),
        })
    }

    pub fn get(&self, id: &str) -> Option<&Scenario> {
        self.ids.get(id).map(|&index| &self.entries[index])
    }
}

impl Recipes {
    fn expand(&self) -> Result<Vec<Scenario>, String> {
        if self.complications.is_empty() {
            return Err("Missing synthetic scenario complications".to_owned());
        }
        let mut expanded = Vec::new();
        let english = words(&self.language_templates, Language::English)?;
        for id in &self.seed_ids {
            let seed = self
                .authored
                .iter()
                .find(|seed| seed.metadata.id == *id)
                .ok_or_else(|| format!("Missing synthetic scenario seed: {id}"))?;
            let language = seed.metadata.language;
            let local = words(&self.language_templates, language)?;
            let opening = seed
                .steps
                .iter()
                .flat_map(|step| &step.transcript)
                .find(|line| line.speaker == Speaker::Caller)
                .ok_or_else(|| format!("Synthetic scenario seed has no caller statement: {id}"))?;
            let translation = (language != Language::English).then_some(english);
            for (index, complication) in self.complications.iter().enumerate() {
                for variation in 1..=10 {
                    let secondary_index = (index + variation) % self.complications.len();
                    let variant = Variant {
                        primary: complication,
                        secondary: &self.complications[secondary_index],
                        witness: index == secondary_index,
                        variation,
                        number: expanded.len() + 1,
                    };
                    expanded.push(variant.build(
                        seed,
                        opening,
                        local,
                        translation,
                        &self.operator_event,
                    )?);
                }
            }
        }
        Ok(expanded)
    }
}

struct Variant<'a> {
    primary: &'a Complication,
    secondary: &'a Complication,
    witness: bool,
    variation: usize,
    number: usize,
}

impl Variant<'_> {
    fn build(
        &self,
        seed: &Scenario,
        opening: &Line,
        local: &Words,
        english: Option<&Words>,
        event: &Value,
    ) -> Result<Scenario, String> {
        let language = seed.metadata.language;
        let prefix = format!("expanded-{:04}", self.number);
        let line_id = |index| format!("{prefix}-line-{index:02}");
        let opening_text = if matches!(language, Language::Arabic | Language::Sami) {
            (
                local.caller_opening.as_str(),
                english.map(|words| words.caller_opening.as_str()),
            )
        } else {
            (opening.original.as_str(), opening.translated.as_deref())
        };
        let by_template = |field: fn(&Words) -> &str| (field(local), english.map(field));
        let by_complication = |phrases| -> Result<_, String> {
            let localized = phrase(phrases, language)?;
            let translation = english
                .map(|_| phrase(phrases, Language::English))
                .transpose()?;
            Ok((localized, translation))
        };
        let secondary = |phrases, fallback: fn(&Words) -> &str| {
            if self.witness {
                Ok(by_template(fallback))
            } else {
                by_complication(phrases)
            }
        };
        use Speaker::{Caller, Operator};
        let descriptions = [
            (Caller, opening.confidence, opening_text),
            (Operator, 0.99, by_template(|word| &word.operator_opening)),
            (Operator, 0.99, by_template(|word| &word.operator_question)),
            (Caller, 0.83, by_complication(&self.primary.primary)?),
            (Operator, 0.99, by_template(|word| &word.operator_readback)),
            (Caller, 0.71, by_complication(&self.primary.followup)?),
            (Operator, 0.99, by_template(|word| &word.operator_check)),
            (
                Caller,
                0.72,
                secondary(&self.secondary.primary, |word| &word.caller_witness)?,
            ),
            (
                Operator,
                0.99,
                by_template(|word| &word.operator_connection_check),
            ),
            (Caller, 0.66, by_template(|word| &word.caller_connection)),
            (Operator, 0.99, by_template(|word| &word.operator_readback)),
            (
                Caller,
                0.69,
                secondary(&self.secondary.followup, |word| &word.caller_connection)?,
            ),
            (
                Operator,
                0.99,
                by_template(|word| &word.operator_certainty_check),
            ),
            (Caller, 0.68, by_complication(&self.primary.correction)?),
            (Operator, 0.99, by_template(|word| &word.operator_question)),
            (
                Caller,
                0.65,
                secondary(&self.secondary.correction, |word| &word.caller_uncertain)?,
            ),
            (Operator, 0.99, by_template(|word| &word.operator_readback)),
            (Caller, 0.64, by_template(|word| &word.caller_uncertain)),
            (Operator, 0.99, by_template(|word| &word.operator_close)),
            (Caller, 0.68, by_template(|word| &word.caller_final_request)),
        ];
        let mut lines = descriptions.into_iter().enumerate().map(
            |(index, (speaker, confidence, (original, translated)))| Line {
                id: line_id(index + 1),
                at_seconds: index as f64 * 4.0,
                speaker,
                original: original.to_owned(),
                language,
                confidence,
                translated: translated
                    .filter(|value| !value.is_empty())
                    .map(str::to_owned),
                extra: HashMap::new(),
            },
        );
        let fact = |key, label, value, confidence, status, id| {
            json!([{"key":key, "label":label, "value":value, "confidence":confidence,
                "status":status, "sourceLineId":line_id(id)}])
        };
        let context = if self.witness {
            (
                "A second account conflicts with the caller's statement",
                "conflict",
            )
        } else {
            (
                "A second complication needs independent confirmation",
                "unconfirmed",
            )
        };
        let descriptions = [
            (
                "Opening statement and synthetic disclosure",
                Some(fact(
                    "incident",
                    "Reported concern",
                    seed.metadata.short_title.as_str(),
                    opening.confidence,
                    "unconfirmed",
                    1,
                )),
            ),
            (
                "First complication",
                Some(fact(
                    "location",
                    "Reported location",
                    "Not independently confirmed",
                    0.71,
                    "unconfirmed",
                    4,
                )),
            ),
            ("Readback and follow-up detail", None),
            (
                "Second overlapping complication",
                Some(fact(
                    "additional-context",
                    "Additional context",
                    context.0,
                    0.72,
                    context.1,
                    8,
                )),
            ),
            ("Intermittent connection", None),
            ("Second complication follow-up", None),
            (
                "Caller corrects an earlier detail",
                Some(fact(
                    "location",
                    "Reported location",
                    "Conflicting details require human review",
                    0.68,
                    "conflict",
                    14,
                )),
            ),
            ("Second correction or corroboration", None),
            (
                "Uncertainty retained",
                Some(fact(
                    "caller-certainty",
                    "Caller certainty",
                    "Caller cannot confirm every detail",
                    0.64,
                    "unconfirmed",
                    18,
                )),
            ),
            ("Human review requested", None),
        ];
        let steps = descriptions
            .into_iter()
            .enumerate()
            .map(|(index, (label, facts))| {
                let mut evidence = HashMap::new();
                if let Some(facts) = facts {
                    evidence.insert("facts".to_owned(), facts);
                }
                if index == 9 {
                    evidence.insert("status".to_owned(), json!("manual"));
                }
                Step {
                    id: format!("{prefix}-step-{}", index + 1),
                    label: label.to_owned(),
                    transcript: lines.by_ref().take(2).collect(),
                    events: vec![event.clone()],
                    evidence,
                }
            })
            .collect();
        let secondary_label = if self.witness {
            "corroborating-witness"
        } else {
            &self.secondary.label
        };
        let mut metadata = seed.metadata.clone();
        metadata.tags.extend([
            "expanded-example".to_owned(),
            "multi-turn".to_owned(),
            "multi-issue".to_owned(),
            "conflicting-witness".to_owned(),
            "unstable-connection".to_owned(),
            "translation-unvalidated".to_owned(),
            format!("variation-{:02}", self.variation),
            self.primary.label.clone(),
            format!("secondary:{secondary_label}"),
            format!("based-on:{}", metadata.id),
        ]);
        let mut seen = HashSet::new();
        metadata.tags.retain(|tag| seen.insert(tag.clone()));
        metadata.id = prefix;
        metadata.expected_outcome =
            "Human review is required; this synthetic example makes no operational disposition."
                .to_owned();
        metadata.required_capabilities = None;
        metadata.units_after_location = None;
        Ok(Scenario { metadata, steps })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expands_multilingual_and_witness_variants_without_operational_proposals() {
        let catalogue = Catalogue::load().unwrap();
        assert_eq!(catalogue.summaries().count(), 1020);
        let finnish = catalogue.get("expanded-0001").unwrap();
        assert_eq!(finnish.metadata.language, Language::Finnish);
        assert_eq!(finnish.steps[1].transcript[1].at_seconds, 12.0);
        assert!(finnish.steps[1].transcript[1].translated.is_some());
        let witness = catalogue.get("expanded-0010").unwrap();
        assert!(witness
            .metadata
            .tags
            .iter()
            .any(|tag| tag == "secondary:corroborating-witness"));
        assert_eq!(witness.steps[3].evidence["facts"][0]["status"], "conflict");
        let sami = catalogue.get("expanded-1000").unwrap();
        assert_eq!(sami.metadata.language, Language::Sami);
        assert_eq!(sami.steps.last().unwrap().evidence["status"], "manual");
        assert!(sami
            .steps
            .iter()
            .all(|step| !step.evidence.contains_key("resources")));
        assert!(catalogue.get("missing").is_none());
    }
}
