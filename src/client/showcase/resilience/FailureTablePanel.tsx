import { failureModes, operationalPlaneInvariant, type FailureModeId } from "../../../shared/ministry/resilience/failure-modes";
import { Callout, Card } from "../core";
import { useI18n } from "../../i18n";

export function FailureTablePanel({ activeIds }: { activeIds: readonly FailureModeId[] }) {
  const { tr } = useI18n();
  return (
    <Card title="Failure table" aside="PPT/112.md section 7">
      <Callout tone="info" title={operationalPlaneInvariant.statement}>
        {tr(operationalPlaneInvariant.detail)}
      </Callout>
      <div className="res-table-scroll">
        <table className="k-table res-failure-table">
          <thead>
            <tr>
              <th scope="col">{tr("Failure")}</th>
              <th scope="col">{tr("Safe behaviour")}</th>
              <th scope="col">{tr("Who is affected")}</th>
              <th scope="col">{tr("The operator sees")}</th>
            </tr>
          </thead>
          <tbody>
            {failureModes.map((mode) => {
              const active = activeIds.includes(mode.id);
              return (
                <tr key={mode.id} className={active ? "res-row-active" : undefined} aria-current={active ? "true" : undefined}>
                  <th scope="row">{tr(mode.failure)}{active && <span className="res-tag res-tag-live">{tr("firing now")}</span>}</th>
                  <td>{tr(mode.safeBehaviour)}</td>
                  <td>{tr(mode.affected)}</td>
                  <td>{tr(mode.operatorMessage)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
