import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { useShift, useShiftState } from "../shift/ShiftProvider";

/** Short, self-dismissing notices from the shift: an overflow, a full queue, a call that could not be answered. */
export function Toasts() {
  const { t, tr } = useI18n();
  const store = useShift();
  const { notices } = useShiftState();

  const text = (notice: (typeof notices)[number]): string => {
    switch (notice.code) {
      case "overflowed":
        return t("Call {sequence} was handed to ERC {centre}: nobody answered in time.", {
          sequence: Number(notice.params?.sequence ?? 0), centre: String(notice.params?.centre ?? "")
        });
      case "queue-full":
        return t("The queue is full.");
      case "answer-failed":
        return t("The call could not be answered. {reason}", { reason: tr(String(notice.params?.reason ?? "")) });
      case "assist-off":
        return t("The assistant is off for this call. Turn AI assist back on to resume proposals.");
      case "incident-closed":
        return t("Incident {number} closed.", { number: String(notice.params?.number ?? "") });
    }
  };

  // The region is always on the page, empty, so that what is put into it is announced: a live region inserted already full is not.
  return (
    <div className="op-toasts" role="status" aria-live="polite">
      {notices.map(notice => (
        <div key={notice.id} className={`op-toast ${notice.tone}`}>
          <Icon name={notice.tone === "error" ? "alert" : notice.tone === "warning" ? "alert-circle" : "info"} size={16} />
          <span>{text(notice)}</span>
          <button type="button" className="op-icon-btn sm" aria-label={t("Dismiss")} onClick={() => store.dismissNotice(notice.id)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
