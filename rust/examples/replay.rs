use northstar_domain::{
    scenarios::Catalogue,
    simulation::{Session, SimulationError, Timeline},
};
use std::io::{BufWriter, Write};

#[derive(Default)]
struct ParityTimeline(u64);

impl Timeline for ParityTimeline {
    fn now(&mut self) -> String {
        "2026-01-01T00:00:00.000Z".to_owned()
    }

    fn new_id(&mut self) -> String {
        self.0 += 1;
        format!("a1000000-0000-4000-8000-{:012x}", self.0)
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let catalogue = Catalogue::load()?;
    let mut output = BufWriter::new(std::io::stdout().lock());
    let mut timeline = ParityTimeline::default();
    for summary in catalogue.summaries() {
        let scenario = catalogue
            .get(&summary.metadata.id)
            .expect("catalogue summary has an entry");
        let mut session = Session::new(scenario, &mut timeline);
        serde_json::to_writer(&mut output, &session)?;
        writeln!(output)?;
        for _ in &scenario.steps {
            match session.advance(scenario, &mut timeline) {
                Ok(()) => {
                    serde_json::to_writer(&mut output, &session)?;
                    writeln!(output)?;
                }
                Err(SimulationError::Paused | SimulationError::Completed) => break,
                Err(error) => return Err(error.into()),
            }
        }
    }
    output.flush()?;
    Ok(())
}
