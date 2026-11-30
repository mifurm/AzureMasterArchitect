import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";

const focusable = 'a[href], button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

interface DialogProps {
  title: string;
  onClose(): void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** When false, only the dialog's own buttons close it (a decision that must not be dismissed by accident). */
  dismissible?: boolean;
}

/**
 * A modal dialog: it takes focus when it opens, keeps Tab inside, closes on Escape and returns focus to what opened it.
 * Put `data-autofocus` on the control that should receive focus first.
 */
export function Dialog({ title, onClose, children, footer, width = 480, dismissible = true }: DialogProps) {
  const { t } = useI18n();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const target = panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current?.querySelector<HTMLElement>(focusable) ?? panel.current;
    target?.focus();
    return () => {
      // What opened the dialog may be gone by now (an alert that was armed and has lapsed): the page is better than nothing.
      if (previous?.isConnected && !(previous as HTMLButtonElement).disabled) previous.focus?.();
      else document.getElementById("op-main")?.focus();
    };
  }, []);

  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    // A control inside the dialog can go away with its own result (a button replaced by its confirmation). Focus then falls to
    // the page behind the modal, where Tab and Escape no longer reach the dialog: bring it back inside.
    const keep = new MutationObserver(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      (element.querySelector<HTMLElement>("[data-autofocus]") ?? element.querySelector<HTMLElement>(focusable) ?? element).focus();
    });
    keep.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
    // Escape keeps working wherever focus has landed.
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || !dismissible || event.defaultPrevented || document.activeElement !== document.body) return;
      event.preventDefault();
      close.current();
    };
    document.addEventListener("keydown", escape);
    return () => { keep.disconnect(); document.removeEventListener("keydown", escape); };
  }, [dismissible]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && dismissible) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !panel.current) return;
    const nodes = [...panel.current.querySelectorAll<HTMLElement>(focusable)].filter(node => node.offsetParent !== null || node === document.activeElement);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  return (
    <div className="op-overlay" onMouseDown={event => { if (event.target === event.currentTarget && dismissible) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className="op-dialog" style={{ width }} tabIndex={-1} onKeyDown={onKeyDown}>
        <div className="op-dialog-h">
          <h2 id={titleId}>{title}</h2>
          {dismissible && <button type="button" className="op-icon-btn" aria-label={t("Close")} onClick={onClose}><Icon name="x" size={16} /></button>}
        </div>
        <div className="op-dialog-b">{children}</div>
        {footer && <div className="op-dialog-f">{footer}</div>}
      </div>
    </div>
  );
}
