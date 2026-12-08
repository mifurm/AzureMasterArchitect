import { useI18n } from "../../i18n";
import { useLetterKeys } from "../letterKeys";
import { Dialog } from "../ui/Dialog";

export function HelpDialog({ onClose }: { onClose(): void }) {
  const { t } = useI18n();
  const [letters, setLetters] = useLetterKeys();
  // Keys made of a single letter are the ones the setting below can switch off; Enter, Esc and the arrows always work.
  const keys: { key: string; meaning: string; letter?: boolean }[] = [
    { key: "A", meaning: t("Answer the next call"), letter: true },
    { key: "H", meaning: t("Hold or resume the call"), letter: true },
    { key: "M", meaning: t("Mute or unmute the call audio"), letter: true },
    { key: "X", meaning: t("End the call (it asks first)"), letter: true },
    { key: "F", meaning: t("Go to the facts to confirm"), letter: true },
    { key: "↑ ↓", meaning: t("Move through the facts") },
    { key: "Enter", meaning: t("Confirm the highlighted fact") },
    { key: "E", meaning: t("Edit the highlighted fact"), letter: true },
    { key: "Shift+Enter", meaning: t("Arm the alert, then confirm it") },
    { key: "Esc", meaning: t("Cancel an armed alert or close a dialog") },
    { key: "?", meaning: t("Show this help"), letter: true }
  ];
  return (
    <Dialog title={t("Keyboard shortcuts")} onClose={onClose} width={520}
      footer={<button type="button" className="op-btn primary" data-autofocus onClick={onClose}>{t("Close")}</button>}>
      <dl className="op-keys">
        {keys.filter(item => letters || !item.letter).map(({ key, meaning }) => (
          <div key={key}><dt><kbd className="op-kbd">{key}</kbd></dt><dd>{meaning}</dd></div>
        ))}
      </dl>
      <div className="op-form-row">
        <div>
          <strong>{t("Single-letter shortcuts")}</strong>
          <small>{t("Turn these off if you type by voice or on a small keyboard. Enter, Esc and Shift+Enter keep working.")}</small>
        </div>
        <div className="op-switch">
          <button type="button" role="switch" aria-checked={letters} aria-label={t("Single-letter shortcuts")} onClick={() => setLetters(!letters)} />
        </div>
      </div>
      <p className="op-dialog-note">{t("Single-key shortcuts never fire while you are typing in a field.")}</p>
      <h3 className="op-dialog-sub">{t("What the screen always does")}</h3>
      <ul className="op-rules">
        <li>{t("The assistant suggests. You confirm what is true.")}</li>
        <li>{t("Nothing is alerted without your explicit approval.")}</li>
        <li>{t("Choosing another unit, or rejecting the proposal, needs a written reason.")}</li>
        <li>{t("If the assistant is off or unavailable, the call carries on by hand.")}</li>
      </ul>
    </Dialog>
  );
}
