import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import type { CallActions } from "../shift/actions";
import type { CallView } from "../shift/callView";
import { candidatePosition, distanceKm, nearestCentre } from "../situation/geometry";
import { focusSoon } from "../ui/focus";
import { percent } from "../ui/format";
import { useMediaQuery } from "../ui/useMediaQuery";

const letter = (index: number) => String.fromCharCode(65 + index);

/** The caller's address: verified, or the candidates the operator has to choose between. */
export function LocationPanel({ view, actions, busy, readOnly }: { view: CallView; actions: CallActions; busy: boolean; readOnly: boolean }) {
  const { t, tr, locale } = useI18n();
  const { locations, verifiedLocation } = view;
  const many = locations.length > 1;
  // Once a unit has been alerted to an address, another candidate can no longer take its place here: that would change the
  // place the alert went to while the response still says it went to the first one.
  const locked = view.decision === "approved" && view.session?.workflowMode !== "live";
  // On a short screen a settled address is one line, so the map above it keeps its height.
  const short = useMediaQuery("(max-height: 859px)");
  // Reading the address back to the caller is for while the caller is on the line.
  const canReadBack = !view.locationByOperator && !readOnly && view.call.state !== "ended";
  // The button that was pressed gives way to the verified address, so the keyboard goes to that address, and Tab from there
  // reaches the response that the address has just made possible.
  const verify = async (id: string) => {
    if (await actions.verifyLocation(id)) focusSoon('[data-focus="location"]');
  };

  if (short && verifiedLocation && !many) {
    const readBack = canReadBack;
    return (
      <section className="op-panel op-loc op-loc-line" aria-labelledby="op-loc-h" data-focus="location" tabIndex={-1}>
        <h2 id="op-loc-h" className="op-sr-only">{t("Location")}: {tr(verifiedLocation.label)}</h2>
        <span className="op-loc-state" title={`${tr(verifiedLocation.label)} · ${tr(verifiedLocation.source)}`}>
          <Icon name="check-circle" size={13} />{view.locationByOperator ? t("Location verified by you") : t("Address matched")}
          <b>{percent(verifiedLocation.confidence * 100, locale)}</b>
        </span>
        {readBack && (
          <button type="button" className="op-btn sm op-loc-readback" disabled={busy} title={t("Records that you confirmed this address with the caller.")}
            aria-label={`${t("Confirm with caller")}: ${tr(verifiedLocation.label)}`} onClick={() => void verify(verifiedLocation.id)}>
            {t("Confirm with caller")}
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="op-panel op-loc" aria-labelledby="op-loc-h">
      <header className="op-panel-h">
        <h2 id="op-loc-h"><Icon name="map-pin" size={16} />{t("Location")}</h2>
        {verifiedLocation
          ? <span className="op-chip sm op-t-mint"><Icon name="check-circle" size={12} />{view.locationByOperator ? t("Location verified by you") : t("Address matched")}</span>
          : locations.length ? <span className="op-chip sm op-t-amber"><Icon name="alert-circle" size={12} />{t("Needs verification")}</span> : null}
        {verifiedLocation && <span className="op-loc-coords op-num op-push">{verifiedLocation.coordinates.join(", ")}</span>}
      </header>
      {locations.length === 0 ? (
        view.writtenLocation ? (
          <p className="op-loc-written">
            <Icon name="edit" size={13} />
            <span>{t("You wrote the address in the record:")} <strong dir="auto">{view.writtenLocation}</strong> <em>{t("It is not matched to the map.")}</em></span>
          </p>
        ) : (
          <p className="op-empty-line">{view.nonUrgent
            ? t("This contact needs no unit, so no address has to be verified.")
            : t("The caller's address appears here and must be verified before any unit is alerted.")}</p>
        )
      ) : (
        <ul className="op-loc-list">
          {locations.map((location, index) => {
            const centre = location.verified ? nearestCentre(candidatePosition(location)) : undefined;
            return (
              <li key={location.id} className={location.verified ? "verified" : ""} data-focus={location.verified ? "location" : undefined} tabIndex={location.verified ? -1 : undefined}>
                {many && <span className="op-loc-pin" aria-hidden="true">{letter(index)}</span>}
                <div className="op-loc-main">
                  <strong dir="auto">{location.verified && <span className="op-sr-only">{view.locationByOperator ? t("Location verified by you") : t("Address matched")}: </span>}{tr(location.label)}</strong>
                  <span className="op-loc-meta">
                    <b>{percent(location.confidence * 100, locale)}</b>
                    <span>{tr(location.source)}</span>
                    {centre && (
                      <span>{t("Nearest centre: {centre} · {km} km", { centre: centre.city, km: Math.round(distanceKm(candidatePosition(location), centre.position)) })}</span>
                    )}
                  </span>
                </div>
                {!location.verified && !readOnly && !locked && (
                  <button type="button" className="op-btn confirm" disabled={busy} aria-label={`${t("Verify")}: ${tr(location.label)}`} onClick={() => void verify(location.id)}>
                    <Icon name="check" size={14} />{t("Verify")}
                  </button>
                )}
                {location.verified && canReadBack && (
                  <button type="button" className="op-btn sm op-loc-readback" disabled={busy} title={t("Records that you confirmed this address with the caller.")}
                    aria-label={`${t("Confirm with caller")}: ${tr(location.label)}`} onClick={() => void verify(location.id)}>
                    <Icon name="phone" size={13} />{t("Confirm with caller")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {many && !verifiedLocation && <p className="op-loc-note"><Icon name="alert" size={13} />{t("Several addresses fit. Ask the caller, then verify exactly one.")}</p>}
      {locations.length > 0 && !verifiedLocation && view.writtenLocation && (
        <p className="op-loc-note"><Icon name="edit" size={13} />{t("You wrote the address in the record:")} <strong dir="auto">{view.writtenLocation}</strong></p>
      )}
      {many && locked && <p className="op-loc-note"><Icon name="lock" size={13} />{t("A unit has been alerted to this address. If it was wrong, correct it where the unit was alerted and note it in the record.")}</p>}
    </section>
  );
}
