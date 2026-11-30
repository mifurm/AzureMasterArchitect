import { BrandMark } from "./operator/chrome/BrandMark";
import { Icon } from "./operator/icons";
import { MenuButton, type MenuEntry } from "./operator/ui/Menu";
import { useHotkeys } from "./operator/useHotkeys";
import { useI18n, type UiLanguage } from "./i18n";
import { useAppMode } from "./mode";
import { themes, useTheme } from "./theme";
import { Radio, RadioGroup } from "./operator/ui/RadioGroup";
import "./launcher.css";

const languages: { id: UiLanguage; label: string }[] = [
  { id: "fi", label: "FI" },
  { id: "sv", label: "SV" },
  { id: "en", label: "EN" }
];

/** The workstation in outline: the queue, the call, the map and the one decision, in the product's own colours. */
function WorkstationPreview() {
  return (
    <svg className="ln-ill" viewBox="0 0 480 230" aria-hidden="true" focusable="false">
      <rect className="bg" x="0" y="0" width="480" height="230" rx="10" />
      <rect className="bar" x="0" y="0" width="480" height="22" rx="10" />
      <circle className="mint" cx="16" cy="11" r="4" />
      <rect className="line2" x="30" y="8" width="70" height="6" rx="3" />
      <rect className="chip accent-fill" x="402" y="6" width="34" height="10" rx="5" />
      <rect className="line2" x="446" y="8" width="24" height="6" rx="3" />

      <g>
        <rect className="panel" x="10" y="30" width="108" height="190" rx="6" />
        <rect className="line2" x="18" y="40" width="50" height="6" rx="3" />
        <rect className="accent-fill" x="18" y="54" width="92" height="22" rx="5" />
        <g>
          <rect className="card sel" x="18" y="84" width="92" height="34" rx="5" />
          <rect className="line" x="26" y="92" width="52" height="6" rx="3" />
          <rect className="red-fill" x="26" y="105" width="30" height="6" rx="3" />
          <rect className="card" x="18" y="124" width="92" height="30" rx="5" />
          <rect className="line2" x="26" y="132" width="44" height="6" rx="3" />
          <rect className="line3" x="26" y="144" width="28" height="5" rx="2.5" />
        </g>
        <rect className="line3" x="18" y="170" width="92" height="5" rx="2.5" />
        <rect className="mint-fill" x="18" y="182" width="62" height="5" rx="2.5" />
        <rect className="line3" x="18" y="194" width="76" height="5" rx="2.5" />
      </g>

      <g>
        <rect className="panel" x="126" y="30" width="216" height="190" rx="6" />
        <circle className="cyan-fill" cx="144" cy="50" r="10" />
        <rect className="line" x="162" y="42" width="84" height="8" rx="4" />
        <rect className="line3" x="162" y="56" width="58" height="5" rx="2.5" />
        <rect className="red-fill" x="288" y="42" width="44" height="12" rx="4" />
        <rect className="line3" x="134" y="72" width="198" height="1" />
        <rect className="line2" x="134" y="82" width="22" height="5" rx="2.5" />
        <rect className="line" x="164" y="82" width="140" height="5" rx="2.5" />
        <rect className="line3" x="164" y="93" width="110" height="5" rx="2.5" />
        <rect className="violet-chip" x="164" y="103" width="40" height="11" rx="4" />
        <rect className="mint-chip" x="208" y="103" width="52" height="11" rx="4" />
        <rect className="line2" x="134" y="124" width="22" height="5" rx="2.5" />
        <rect className="line" x="164" y="124" width="120" height="5" rx="2.5" />
        <rect className="line3" x="164" y="135" width="150" height="5" rx="2.5" />
        <rect className="line3" x="134" y="150" width="198" height="1" />
        <rect className="line2" x="134" y="158" width="46" height="6" rx="3" />
        <rect className="row violet" x="134" y="170" width="198" height="18" rx="4" />
        <rect className="line" x="142" y="176" width="70" height="6" rx="3" />
        <rect className="mint-btn" x="288" y="173" width="36" height="12" rx="4" />
        <rect className="row" x="134" y="192" width="198" height="18" rx="4" />
        <rect className="line" x="142" y="198" width="84" height="6" rx="3" />
        <path className="tick" d="M296 200l3 3 6-7" />
      </g>

      <g>
        <rect className="panel" x="350" y="30" width="120" height="92" rx="6" />
        <circle className="ring" cx="410" cy="76" r="34" />
        <circle className="ring" cx="410" cy="76" r="22" />
        <circle className="red-fill" cx="410" cy="76" r="4" />
        <rect className="mint-fill" x="420" y="88" width="10" height="10" rx="3" />
        <rect className="grey-fill" x="388" y="56" width="9" height="9" rx="3" />
        <path className="route" d="M410 76L424 92" />
        <rect className="panel decision" x="350" y="128" width="120" height="92" rx="6" />
        <rect className="line2" x="358" y="138" width="54" height="6" rx="3" />
        <rect className="card sel" x="358" y="150" width="104" height="28" rx="5" />
        <rect className="line" x="366" y="157" width="40" height="6" rx="3" />
        <rect className="line3" x="366" y="168" width="58" height="5" rx="2.5" />
        <rect className="accent-fill" x="358" y="188" width="104" height="24" rx="6" />
        <rect className="ink" x="392" y="197" width="36" height="6" rx="3" />
      </g>
    </svg>
  );
}

/** The demo in outline: a measured comparison, a few numbers and the system behind them. */
function DemoPreview() {
  return (
    <svg className="ln-ill" viewBox="0 0 480 230" aria-hidden="true" focusable="false">
      <rect className="bg" x="0" y="0" width="480" height="230" rx="10" />
      <rect className="bar" x="0" y="0" width="480" height="22" rx="10" />
      <rect className="line2" x="14" y="8" width="64" height="6" rx="3" />
      <rect className="line3" x="90" y="8" width="46" height="6" rx="3" />
      <rect className="line3" x="148" y="8" width="52" height="6" rx="3" />
      <rect className="line3" x="212" y="8" width="40" height="6" rx="3" />

      <rect className="panel" x="10" y="30" width="226" height="108" rx="6" />
      <rect className="line2" x="20" y="40" width="80" height="7" rx="3.5" />
      <rect className="line3" x="20" y="58" width="60" height="5" rx="2.5" />
      <rect className="grey-fill" x="88" y="56" width="130" height="9" rx="4.5" />
      <rect className="line3" x="20" y="76" width="60" height="5" rx="2.5" />
      <rect className="accent-fill" x="88" y="74" width="74" height="9" rx="4.5" />
      <rect className="line3" x="20" y="94" width="60" height="5" rx="2.5" />
      <rect className="mint-fill" x="88" y="92" width="52" height="9" rx="4.5" />
      <rect className="line3" x="20" y="112" width="60" height="5" rx="2.5" />
      <rect className="cyan-fill" x="88" y="110" width="96" height="9" rx="4.5" />

      <rect className="panel" x="244" y="30" width="226" height="108" rx="6" />
      <g>
        <rect className="card" x="254" y="42" width="66" height="40" rx="5" />
        <rect className="line3" x="262" y="50" width="34" height="5" rx="2.5" />
        <rect className="mint-fill" x="262" y="62" width="40" height="10" rx="3" />
        <rect className="card" x="326" y="42" width="66" height="40" rx="5" />
        <rect className="line3" x="334" y="50" width="34" height="5" rx="2.5" />
        <rect className="accent-fill" x="334" y="62" width="30" height="10" rx="3" />
        <rect className="card" x="398" y="42" width="62" height="40" rx="5" />
        <rect className="line3" x="406" y="50" width="30" height="5" rx="2.5" />
        <rect className="cyan-fill" x="406" y="62" width="36" height="10" rx="3" />
      </g>
      <path className="spark" d="M254 120l30-12 28 6 32-18 30 10 32-16 54 8" />

      <rect className="panel" x="10" y="146" width="460" height="74" rx="6" />
      <g>
        <rect className="node accent" x="26" y="168" width="64" height="30" rx="6" />
        <rect className="node" x="118" y="168" width="64" height="30" rx="6" />
        <rect className="node" x="210" y="156" width="64" height="22" rx="6" />
        <rect className="node" x="210" y="188" width="64" height="22" rx="6" />
        <rect className="node" x="302" y="168" width="64" height="30" rx="6" />
        <rect className="node mint" x="394" y="168" width="64" height="30" rx="6" />
        <path className="wire" d="M90 183h28M182 183h14l0-16h14M196 183l0 16h14M274 167h14l0 16h14M274 199h14l0-16M366 183h28" />
      </g>
    </svg>
  );
}

/** The first screen: two ways into the product, named for who they are for. Nothing is selected for the visitor. */
export function Launcher() {
  const { t, language, setLanguage } = useI18n();
  const { setMode } = useAppMode();
  const { theme, setTheme } = useTheme();

  useHotkeys([
    { key: "1", handler: () => setMode("operator") },
    { key: "2", handler: () => setMode("demo") }
  ]);

  const themeItems: MenuEntry[] = [
    { kind: "heading", label: t("Theme") },
    ...themes.map((entry): MenuEntry => ({ id: entry.id, label: t(entry.name), checked: theme === entry.id, onSelect: () => setTheme(entry.id) }))
  ];

  return (
    <div className="ln">
      <header className="ln-top">
        <span className="ln-brand"><BrandMark size={30} /><span>Northstar <b>112</b></span></span>
        <div className="ln-tools">
          <RadioGroup label={t("Interface language")}>
            {languages.map(item => (
              <Radio key={item.id} checked={language === item.id} lang={item.id} onSelect={() => setLanguage(item.id)}>{item.label}</Radio>
            ))}
          </RadioGroup>
          <MenuButton label={t("Theme")} items={themeItems} align="end" className="ln-icon-btn"><Icon name="contrast" size={17} /></MenuButton>
        </div>
      </header>

      <main className="ln-main" id="main">
        <p className="ln-eyebrow"><Icon name="shield-check" size={14} />{t("Proof of concept · synthetic data")}</p>
        <h1>{t("AI-assisted call handling for the 112 operator")}</h1>
        <p className="ln-lede">{t("The assistant listens, translates and proposes. The operator confirms what it suggests and decides every alert.")}</p>

        <div className="ln-cards">
          <article className="ln-card ln-primary" aria-labelledby="ln-op-h">
            <WorkstationPreview />
            <div className="ln-body">
              <span className="ln-kicker"><Icon name="headset" size={15} />{t("For the 112 operator")}</span>
              <h2 id="ln-op-h">{t("112 operator workstation")}</h2>
              <p>{t("Work a simulated shift. Answer the queue, check the location, confirm what the caller says and decide which unit to alert.")}</p>
              <ul className="ln-tags">
                <li>{t("Work queue")}</li><li>{t("Live transcript")}</li><li>{t("Response proposal")}</li><li>{t("Incident record")}</li>
              </ul>
              <button type="button" className="ln-cta primary" onClick={() => setMode("operator")}>
                {t("Open the workstation")}<kbd className="op-kbd">1</kbd>
              </button>
            </div>
          </article>

          <article className="ln-card" aria-labelledby="ln-demo-h">
            <DemoPreview />
            <div className="ln-body">
              <span className="ln-kicker"><Icon name="sparkles" size={15} />{t("For the evaluation")}</span>
              <h2 id="ln-demo-h">{t("Guided demo")}</h2>
              <p>{t("A tour of what the platform can do: the same call with and without the assistant, the evidence behind the numbers, the architecture and the safety checks.")}</p>
              <ul className="ln-tags">
                <li>{t("Ministry showcase")}</li><li>{t("Executive")}</li><li>{t("Evaluation")}</li><li>{t("Assurance")}</li>
              </ul>
              <button type="button" className="ln-cta" onClick={() => setMode("demo")}>
                {t("Open the guided demo")}<kbd className="op-kbd">2</kbd>
              </button>
            </div>
          </article>
        </div>
      </main>

      <footer className="ln-foot">
        <p><Icon name="info" size={14} />{t("All calls, callers, units and records are synthetic. Telephony and the ERICA link are simulated.")}</p>
      </footer>
    </div>
  );
}
