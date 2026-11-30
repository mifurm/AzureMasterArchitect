import { useI18n, type UiLanguage } from "../../i18n";
import { useAppMode } from "../../mode";
import { getHumanRole } from "../../roles";
import { themes, useTheme } from "../../theme";
import { Icon } from "../icons";
import { LetterKbd, useLetterShortcut } from "../ui/LetterKbd";
import { MenuButton, type MenuEntry } from "../ui/Menu";
import { deskStatus, formatCentreClock, formatCentreDate, formatDuration, queueTone, shiftMetrics } from "../shift/model";
import { operationalRoles, useOperator, type OperationalRole } from "../shift/identity";
import { useNow, useShift, useShiftState } from "../shift/ShiftProvider";
import { BrandMark } from "./BrandMark";
import type { Page } from "./NavRail";
import { Radio, RadioGroup } from "../ui/RadioGroup";

const languages: { id: UiLanguage; label: string }[] = [
  { id: "fi", label: "FI" },
  { id: "sv", label: "SV" },
  { id: "en", label: "EN" }
];

interface TopBarProps {
  onNavigate(page: Page): void;
  onHelp(): void;
  onTraining(): void;
}

export function TopBar({ onNavigate, onHelp, onTraining }: TopBarProps) {
  const { t, tr, language, setLanguage, locale } = useI18n();
  const helpKey = useLetterShortcut("?");
  const { setMode } = useAppMode();
  const { theme, setTheme } = useTheme();
  const operator = useOperator();
  const store = useShift();
  const { calls, presence, speed } = useShiftState();
  const now = useNow();
  const metrics = shiftMetrics(calls, now);
  const status = deskStatus(calls, presence);
  // Leaving mid-call would drop the calls from this screen, so the way out waits until the line is free.
  const busy = metrics.open > 0 || metrics.wrapUp > 0;
  const tone = queueTone(metrics.longestWaitMs);

  const statusLabel: Record<typeof status, string> = {
    ready: t("Available"), "on-call": t("On call"), "wrap-up": t("Wrap-up"), break: t("Break")
  };
  const statusItems: MenuEntry[] = [
    { kind: "heading", label: t("Availability") },
    { id: "ready", label: t("Available · ready for calls"), checked: presence === "ready", onSelect: () => store.setPresence("ready") },
    { id: "break", label: t("Break · calls go to other centres"), checked: presence === "break", onSelect: () => store.setPresence("break") }
  ];

  const userItems: MenuEntry[] = [
    { kind: "heading", label: `${operator.name} · ${tr(operator.roleLabel)}` },
    ...operationalRoles.map((role: OperationalRole): MenuEntry => ({
      id: role,
      label: tr(getHumanRole(role).label),
      checked: operator.role === role,
      disabled: busy,
      onSelect: () => operator.setRole(role)
    })),
    { kind: "separator" },
    { id: "shortcuts", label: t("Keyboard shortcuts"), icon: "keyboard", hint: "?", onSelect: onHelp },
    { id: "training", label: t("Training controls"), icon: "settings", onSelect: onTraining },
    { kind: "separator" },
    { id: "demo", label: t("Guided demo"), icon: "monitor", disabled: busy, onSelect: () => setMode("demo") },
    { id: "start", label: t("Start screen"), icon: "home", disabled: busy, onSelect: () => setMode("launcher") },
    { kind: "separator", narrowOnly: true },
    { kind: "heading", label: t("Interface language"), narrowOnly: true },
    ...languages.map((item): MenuEntry => ({
      id: `language-${item.id}`, label: tr(item.id === "fi" ? "Finnish" : item.id === "sv" ? "Swedish" : "English"),
      checked: language === item.id, narrowOnly: true, onSelect: () => setLanguage(item.id)
    })),
    { kind: "heading", label: t("Theme"), narrowOnly: true },
    ...themes.map((entry): MenuEntry => ({ id: `theme-${entry.id}`, label: t(entry.name), checked: theme === entry.id, narrowOnly: true, onSelect: () => setTheme(entry.id) }))
  ];

  const themeItems: MenuEntry[] = [
    { kind: "heading", label: t("Theme") },
    ...themes.map((entry): MenuEntry => ({ id: entry.id, label: t(entry.name), checked: theme === entry.id, onSelect: () => setTheme(entry.id) }))
  ];

  return (
    <header className="op-bar-top op-chrome">
      <button type="button" className="op-brand" aria-label={t("Northstar 112 workstation")} onClick={() => onNavigate("workstation")}>
        <span className="op-brand-mark"><BrandMark /></span>
        <span className="op-brand-name">Northstar <b>112</b></span>
      </button>

      <div className="op-tb-cell op-tb-centre" title={t("Emergency response centre and desk")}>
        <Icon name="building" size={16} />
        <span className="op-stack">
          <strong><span className="op-long">{t("Emergency Response Centre {centre}", { centre: operator.centre })}</span><span className="op-short">{operator.centre}</span></strong>
          <span>{t("Desk {desk}", { desk: operator.desk })}</span>
        </span>
      </div>

      <div className="op-tb-cell op-tb-person" title={t("Operator and role")}>
        <Icon name="headset" size={16} />
        <span className="op-stack">
          <strong>{operator.name}</strong>
          <span>{tr(operator.roleLabel)}</span>
        </span>
      </div>

      <MenuButton label={`${t("Availability")}: ${statusLabel[status]}`} items={statusItems} className={`op-status-btn ${status === "ready" ? "ready" : status === "break" ? "break" : ""}`}>
        <i className={`op-dot ${status === "on-call" ? "live" : status === "break" ? "warn" : status === "wrap-up" ? "warn" : ""}`} />
        {statusLabel[status]}
        <Icon name="chevron-down" size={14} />
      </MenuButton>

      <button type="button" className={`op-tb-queue ${metrics.waiting ? tone : "idle"}`} onClick={() => onNavigate("workstation")} title={t("Calls waiting in the queue and the longest wait")}>
        <Icon name="hourglass" size={15} />
        {metrics.waiting ? (
          <>
            <span><b>{metrics.waiting}</b> {t("waiting")}</span>
            <span className="op-tb-sep" aria-hidden="true" />
            <span className="op-tb-longest">{t("longest")} <b>{formatDuration(metrics.longestWaitMs)}</b></span>
          </>
        ) : (
          <span>{t("Queue empty")}</span>
        )}
      </button>

      <span className="op-grow" />

      <div className="op-tb-clock" role="timer" aria-label={t("Helsinki time {time}", { time: formatCentreClock(now, locale) })}>
        <strong>{formatCentreClock(now, locale)}</strong>
        <span>Helsinki<span className="op-tb-date"> · {formatCentreDate(now, locale)}</span></span>
      </div>

      {speed !== 1 && (
        <button type="button" className="op-tb-speed" aria-label={t("Speed {speed}×", { speed })} onClick={onTraining} title={t("Training speed: scripted calls play faster than real time. Select to change it.")}>
          <Icon name="clock" size={14} />
          <span className="op-tb-speed-long">{t("Speed {speed}×", { speed })}</span>
          <span className="op-tb-speed-short" aria-hidden="true">{speed}×</span>
        </button>
      )}

      <RadioGroup className="op-seg op-seg-lang" label={t("Interface language")}>
        {languages.map(item => (
          <Radio key={item.id} checked={language === item.id} lang={item.id} onSelect={() => setLanguage(item.id)}>
            {item.label}
          </Radio>
        ))}
      </RadioGroup>

      <MenuButton label={t("Theme")} items={themeItems} align="end" className="op-icon-btn op-tb-theme">
        <Icon name="contrast" size={17} />
      </MenuButton>

      <button type="button" className="op-btn-help" aria-label={t("Help and keyboard shortcuts")} aria-keyshortcuts={helpKey} onClick={onHelp}>
        <Icon name="keyboard" size={16} />
        <LetterKbd>?</LetterKbd>
      </button>

      <MenuButton label={`${t("User menu")}: ${operator.name} (${operator.initials})`} items={userItems} align="end" className="op-user-btn">
        <span className="op-avatar" data-initials={operator.initials} aria-hidden="true" />
        <Icon name="chevron-down" size={14} />
      </MenuButton>
    </header>
  );
}
