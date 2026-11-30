import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "../icons";

export interface MenuItem {
  kind?: "item";
  id: string;
  label: string;
  icon?: IconName;
  /** Small right-aligned text, such as a shortcut. */
  hint?: string;
  /** The selected choice in a menu of mutually exclusive choices. */
  checked?: boolean;
  disabled?: boolean;
  tone?: "danger";
  /** Shown only when the window is narrow and the control it stands for has left the top bar. */
  narrowOnly?: boolean;
  onSelect(): void;
}

export type MenuEntry =
  | MenuItem
  | { kind: "heading"; label: string; narrowOnly?: boolean }
  | { kind: "separator"; narrowOnly?: boolean };

interface MenuButtonProps {
  /** Accessible name of the button and of the menu. */
  label: string;
  items: MenuEntry[];
  className?: string;
  align?: "start" | "end";
  disabled?: boolean;
  children: ReactNode;
}

const itemSelector = '[role^="menuitem"]:not(:disabled)';

/**
 * A button that opens a menu. The menu is positioned against the viewport, so a scrolling or clipping panel around
 * the button never cuts it off. Arrow keys move, Home and End jump, Escape closes and returns to the button.
 */
export function MenuButton({ label, items, className, align = "start", disabled, children }: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top?: number; bottom?: number; left?: number; right?: number }>();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom;
    const above = below < 240 && rect.top > below;
    setPosition({
      ...(above ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      ...(align === "end" ? { right: Math.max(8, window.innerWidth - rect.right) } : { left: Math.max(8, rect.left) })
    });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled), ' + itemSelector)?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const nodes = [...(menu.current?.querySelectorAll<HTMLElement>(itemSelector) ?? [])].filter(node => node.offsetParent !== null);
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    const move = (next: number) => { event.preventDefault(); nodes[(next + nodes.length) % nodes.length]?.focus(); };
    if (event.key === "ArrowDown") move(index + 1);
    else if (event.key === "ArrowUp") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(nodes.length - 1);
    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
    else if (event.key === "Tab") close(false);
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={() => setOpen(current => !current)}
        onKeyDown={event => { if (event.key === "ArrowDown" && !open) { event.preventDefault(); setOpen(true); } }}
      >
        {children}
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" aria-label={label} className="op-menu" style={position} onKeyDown={onKeyDown}>
          {items.map((entry, index) => {
            const narrow = entry.narrowOnly ? " op-menu-narrow" : "";
            if (entry.kind === "separator") return <div key={`s${index}`} className={`op-menu-sep${narrow}`} role="separator" />;
            if (entry.kind === "heading") return <div key={`h${index}`} className={`op-menu-heading${narrow}`} role="presentation">{entry.label}</div>;
            // An item with a `checked` value is one of a set of exclusive choices; the others are commands.
            const choice = entry.checked !== undefined;
            return (
              <button
                key={entry.id}
                type="button"
                role={choice ? "menuitemradio" : "menuitem"}
                aria-checked={choice ? !!entry.checked : undefined}
                disabled={entry.disabled}
                className={`op-menu-item${entry.tone === "danger" ? " danger" : ""}${narrow}`}
                onClick={() => { close(true); entry.onSelect(); }}
              >
                <span className="op-menu-mark" aria-hidden="true">
                  {choice ? (entry.checked ? <Icon name="check" size={14} /> : null) : entry.icon ? <Icon name={entry.icon} size={15} /> : null}
                </span>
                <span className="op-menu-label">{entry.label}</span>
                {entry.hint && <span className="op-menu-hint">{entry.hint}</span>}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
