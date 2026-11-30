import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import { Icon, type IconName } from "../icons";
import { shiftTemplates, languageCode, type Channel } from "../shift/model";
import { useShift, useShiftState } from "../shift/ShiftProvider";
import type { Speed } from "../shift/store";
import { Dialog } from "../ui/Dialog";
import { Radio, RadioGroup } from "../ui/RadioGroup";

const channelIcon: Record<Channel, IconName> = { voice: "phone-incoming", ecall: "car", text: "message", app: "smartphone" };
const speeds: Speed[] = [1, 2, 4];

/** The instructor's panel of a training environment: pace the shift, add a specific call, start again. */
export function TrainingDialog({ onClose }: { onClose(): void }) {
  const { t, tr } = useI18n();
  const store = useShift();
  const { autoArrivals, speed } = useShiftState();
  const [confirmRestart, setConfirmRestart] = useState(false);
  // The control that was pressed gives way to its confirmation, so the keyboard goes to the safe choice, and back to the
  // button when the question is withdrawn. Layout effects: before the dialog's own net looks for focus that has been lost.
  const asked = useRef(false);
  const restartButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (confirmRestart) { asked.current = true; cancelButton.current?.focus(); }
    else if (asked.current) { asked.current = false; restartButton.current?.focus(); }
  }, [confirmRestart]);

  return (
    <Dialog title={t("Training controls")} onClose={onClose} width={560}
      footer={<button type="button" className="op-btn primary" data-autofocus onClick={onClose}>{t("Done")}</button>}>
      <p className="op-dialog-note">
        {t("This is a training environment. Calls, callers, units and records are synthetic, telephony is simulated and nothing is sent to ERICA or to a real unit.")}
      </p>

      <div className="op-form-row">
        <div>
          <strong>{t("Calls arrive on their own")}</strong>
          <small>{t("A new contact joins the queue every 30 to 50 seconds while you are available.")}</small>
        </div>
        <div className="op-switch">
          <button type="button" role="switch" aria-checked={autoArrivals} aria-label={t("Calls arrive on their own")} onClick={() => store.setAutoArrivals(!autoArrivals)} />
        </div>
      </div>

      <div className="op-form-row">
        <div>
          <strong>{t("Call speed")}</strong>
          <small>{t("How fast a call's script is played. 1× is real time.")}</small>
        </div>
        <RadioGroup label={t("Call speed")}>
          {speeds.map(value => (
            <Radio key={value} checked={speed === value} onSelect={() => store.setSpeed(value)}>{value}×</Radio>
          ))}
        </RadioGroup>
      </div>

      <h3 className="op-dialog-sub">{t("Add a call to the queue")}</h3>
      <ul className="op-add-list">
        {shiftTemplates.map((template, index) => (
          <li key={`${template.scenarioId}-${index}`}>
            <button type="button" className="op-add-item" onClick={() => store.inject(template)}>
              <Icon name={channelIcon[template.channel]} size={16} />
              <span>{tr(template.label ?? template.scenarioId)}</span>
              <span className="op-lang">{languageCode(template.language)}</span>
              <Icon name="plus" size={14} />
            </button>
          </li>
        ))}
      </ul>

      <div className="op-form-row">
        <div>
          <strong>{t("Restart the shift")}</strong>
          <small>{t("Clears the queue and this screen's calls. Saved calls stay in Incidents.")}</small>
        </div>
        {confirmRestart ? (
          <div className="op-inline-actions">
            <button type="button" className="op-btn danger sm" onClick={() => { store.reset(); setConfirmRestart(false); onClose(); }}>{t("Restart now")}</button>
            <button ref={cancelButton} type="button" className="op-btn ghost sm" onClick={() => setConfirmRestart(false)}>{t("Cancel")}</button>
          </div>
        ) : (
          <button ref={restartButton} type="button" className="op-btn sm" onClick={() => setConfirmRestart(true)}>{t("Restart the shift")}</button>
        )}
      </div>
    </Dialog>
  );
}
