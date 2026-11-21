import { useId } from "react";
import { useI18n } from "./i18n";
import { themes, useTheme, type ThemeId } from "./theme";
import "./theme-picker.css";

const nativeNames: Record<ThemeId, string> = {
  aurora: "Revontuli",
  suomi: "Suomi",
  kesa: "Kesä",
  kaamos: "Kaamos"
};

/** Compact header control: one colour chip per theme, each chip painted with its own tokens. */
export function ThemeSwitcher() {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();
  const labelId = useId();
  const current = themes.find((entry) => entry.id === theme) ?? themes[0];
  return (
    <div className="theme-switcher" role="radiogroup" aria-labelledby={labelId}>
      <span id={labelId}>{t("Theme")} · {t(current.name)}</span>
      <div className="theme-swatches">
        {themes.map((entry) => (
          <label key={entry.id} className="theme-swatch" title={`${t(entry.name)}: ${t(entry.description)}`}>
            <input type="radio" name="ui-theme" value={entry.id} checked={theme === entry.id}
              aria-label={t(entry.name)} onChange={() => setTheme(entry.id)} />
            <span className="theme-swatch-ring">
              <span className="theme-swatch-chip" data-theme={entry.id} />
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** A miniature of the real UI drawn with the theme's own tokens, so what you see is what you get. */
function ThemePreview({ id }: { id: ThemeId }) {
  return (
    <div className="theme-preview" data-theme={id} aria-hidden="true">
      <div className="tp-bar">
        <span className="tp-mark">N</span>
        <span className="tp-nav"><i className="on" /><i /><i /></span>
      </div>
      <div className="tp-body">
        <div className="tp-card">
          <small>112</small>
          <strong>6 s</strong>
          <span className="tp-pills"><em className="m" /><em className="a" /><em className="b" /></span>
        </div>
        <div className="tp-side">
          <span className="tp-cta">Aa</span>
          <span className="tp-line" />
          <span className="tp-line short" />
        </div>
      </div>
    </div>
  );
}

/** Showcase overview section: the proposals side by side, with a short reason for each. */
export function ThemeGallery() {
  const { t, language } = useI18n();
  const { theme, setTheme } = useTheme();
  return (
    <section className="theme-gallery" aria-label={t("Choose a look")}>
      <h2>{t("Choose a look")}</h2>
      <p className="theme-gallery-intro">
        {t("Pick the colours that suit the room: a projector, a dark operations room or a printout. Your choice is remembered in this browser.")}
      </p>
      <div className="theme-cards">
        {themes.map((entry) => {
          const active = theme === entry.id;
          const name = t(entry.name);
          return (
            <button key={entry.id} type="button" className="theme-card" aria-pressed={active} onClick={() => setTheme(entry.id)}>
              <ThemePreview id={entry.id} />
              <span className="theme-card-head">
                <strong>{name}</strong>
                {language !== "fi" && nativeNames[entry.id] !== name && <em lang="fi">{nativeNames[entry.id]}</em>}
                <small>{t(entry.scheme === "dark" ? "Dark" : "Light")}</small>
              </span>
              <span className="theme-card-text">{t(entry.description)}</span>
              <span className="theme-dots" data-theme={entry.id} aria-hidden="true">
                <i /><i /><i /><i /><i /><i />
              </span>
              <span className="theme-card-action">{active ? t("In use") : t("Use this look")}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
