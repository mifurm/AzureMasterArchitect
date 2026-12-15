import type { SourceRef } from "./provenance.js";

/**
 * Published facts about Finland's 112 service. Every figure here was read from
 * the cited primary source (112.fi, the Ministry of the Interior's performance
 * agreement, the 2027 budget proposal and the Finnish Government) in November 2026.
 * Nothing in this file is synthetic.
 */
export const sources = {
  performanceAgreement: {
    label: "Sisäministeriö–Hätäkeskuslaitos tulossopimus 2026–2029 (signed 15 Dec 2025)",
    url: "https://intermin.fi/documents/1410869/254199139/H%C3%84KE%20tulossopimus%202026-2029.pdf/948ce4fb-e0a2-d97c-fb32-cd8167741c44/H%C3%84KE%20tulossopimus%202026-2029.pdf?t=1768227281094",
    date: "2025-12-15"
  },
  accounts2025: {
    label: "Hätäkeskuslaitos: Vuoden 2025 tilinpäätöksen tiivistelmä",
    url: "https://112.fi/tilinpaatos-2025"
  },
  statistics2025: {
    label: "112.fi: Hätäilmoitusten määrä alhaisimmillaan (3 Feb 2026)",
    url: "https://112.fi/-/hatailmoitusten-maara-alhaisimmillaan",
    date: "2026-02-03"
  },
  statisticsH12026: {
    label: "112.fi: Hätäkeskuslaitoksen tilastot tammi–kesäkuu 2026 (3 Sep 2026)",
    url: "https://112.fi/-/hatatekstiviestien-maara-kasvoi",
    date: "2026-09-03"
  },
  midsummer2026: {
    label: "112.fi: Juhannuksena eniten tehtäviä ensihoidolle, hätäilmoituksia yhteensä 28 115 (22 Jun 2026)",
    url: "https://112.fi/-/juhannuksena-eniten-tehtavia-ensihoidolle-hatailmoituksia-yhteensa-28-115",
    date: "2026-06-22"
  },
  budget2027: {
    label: "Talousarvioesitys 2027: Hätäkeskuslaitos (2025 actuals, 2026–2027 targets)",
    url: "https://budjetti.vm.fi/indox/sisalto.jsp?lang=fi&maindoc=/2027/tae/hallituksenEsitys/hallituksenEsitys.xml&id=/2027/tae/hallituksenEsitys/YksityiskohtaisetPerustelut/26/30/02/02.html"
  },
  languageService: {
    label: "112.fi eKäsikirja: Palvelu eri kielillä",
    url: "https://112.fi/ekasikirja-palvelu-eri-kielilla"
  },
  ecall: {
    label: "112.fi: eCall estää liikennekuolemia, aiheettomat ilmoitukset kuormittavat (16 Mar 2026)",
    url: "https://112.fi/-/ecall-hatapuhelujarjestelma-estaa-liikennekuolemia-aiheettomat-ilmoitukset-kuormittavat-hatakeskuksia",
    date: "2026-03-16"
  },
  rtt: {
    label: "Government: Real-time text for emergency notifications to be deployed by June 2027",
    url: "https://valtioneuvosto.fi/en/-/1410869/real-time-text-for-emergency-notifications-to-be-deployed-by-june-2027",
    date: "2025-10-23"
  },
  ministryAiColumn: {
    label: "Sisäministeriö: Tekoäly toiminnan peilinä (column, 18 Jun 2026)",
    url: "https://valtioneuvosto.fi/-/1410869/tekoaly-toiminnan-peilina-mahdollisuus-viranomaistyon-siilojen-murtamiseen-",
    date: "2026-06-18"
  },
  agenticFinland: {
    label: "VM: Agenttinen Suomi (13 Oct 2026)",
    url: "https://valtioneuvosto.fi/-/10623/agenttinen-suomi-julkaisu-tarkastelee-tekoalyagenttien-roolia-julkisen-hallinnon-uudistamisessa",
    date: "2026-10-13"
  },
  digitalOmnibus: {
    label: "Regulation (EU) 2026/1744 Digital Omnibus on AI (OJ 24 Jul 2026)",
    url: "https://www.europarl.europa.eu/legislative-train/package-digital-package/file-digital-omnibus-on-ai",
    date: "2026-07-24"
  },
  eenaAiReport: {
    label: "EENA AI Special Project final report (Dec 2024)",
    url: "https://eena.org/wp-content/uploads/2024/12/2024_12_02_EENA_AI_Project_Final_Report.pdf",
    date: "2024-12-05"
  },
  azureSpeechLanguages: {
    label: "Microsoft Learn: Azure AI Speech language support (checked 21 Nov 2026)",
    url: "https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support",
    date: "2026-11-21"
  },
  azureTranslatorLanguages: {
    label: "Microsoft Learn: Azure Translator language support (checked 21 Nov 2026)",
    url: "https://learn.microsoft.com/en-us/azure/ai-services/translator/language-support",
    date: "2026-11-21"
  },
  callerLocation: {
    label: "112.fi: Hätäpuhelun paikannus (AML in every phone sold in Europe since March 2022; positioning request in under 10 s; its limits)",
    url: "https://112.fi/sijaintitieto"
  },
  cisaTdos: {
    label: "CISA: Cyber Risks to 911: Telephony Denial of Service (June 2020)",
    url: "https://www.cisa.gov/sites/default/files/publications/Cyber%20Risks%20to%20911%20TDoS_6.4.2020%20-%20%28508c%29.pdf",
    date: "2020-06-04"
  },
  arizonaAutodial2016: {
    label: "Ars Technica: iPhone hack that threatened emergency 911 system lands teen in jail (28 Oct 2016)",
    url: "https://arstechnica.com/information-technology/2016/10/teen-arrested-for-iphone-hack-that-threatened-emergency-911-system/",
    date: "2016-10-28"
  },
  swattingSurvey2026: {
    label: "NPR: Swatters are using AI voices to deceive 911 dispatchers (APCO and Public Safety Threat Alliance survey, 766 respondents)",
    url: "https://www.wqln.org/npr-news/2026-11-11/swatters-are-using-ai-voices-to-deceive-911-dispatchers-and-its-only-getting-worse",
    date: "2026-11-11"
  }
} as const satisfies Record<string, SourceRef>;

/** Calendar-year 2025 actuals. */
export const actual2025 = {
  notifications: 2_652_550,
  emergencyCalls: 2_603_470,
  tasksForwarded: 1_384_720,
  notificationsPerDay: 7_300,
  notBelongingToEmergencyNumber: 505_000,
  notBelongingPrevYear: 568_500,
  maliciousOrInappropriate: 29_000,
  maliciousOrInappropriatePrevYear: 29_680,
  meanAnswerSeconds: 6,
  meanAnswerSecondsPrevYear: 7,
  answeredWithin30sPercent: 98,
  fteTotal: 616.3,
  resourceUtilisationPercent: 96.7,
  utilisationByCentrePercent: { min: 92.9, max: 103.1 },
  attritionPercent: 5.9,
  notificationsPerDutyFte: 5_330,
  costPerNotificationEur: 27.4,
  costPerResidentEur: 12.8,
  grossExpenditureKEur: 74_755,
  taskSplitPercent: { ems: 50, police: 37, social: 7, rescue: 6 },
  interpreted: {
    calls: 1_844,
    callsPrevYear: 1_469,
    languages: 41,
    languagesPrevYear: 37,
    byLanguage: { Russian: 710, Ukrainian: 594, Arabic: 214 }
  },
  emergencyTextMessages: 23_900,
  emergencyTextMessagesPrevYear: 7_390,
  ericaMonthsBelowAvailabilityTarget: 2
} as const;

/** First half of 2026. */
export const actualH12026 = {
  notifications: 1_279_000,
  notificationsH12025: 1_247_000,
  notBelongingToEmergencyNumber: 234_000,
  maliciousOrInappropriate: 16_000,
  meanAnswerSeconds: 5,
  answeredWithin30sPercent: 99,
  forwardedAsTaskPercent: 52,
  notificationsPerOperatorHour: 7.3,
  notificationsPerOperatorHourH12025: 7.6,
  emergencyTextMessages: 23_000,
  midsummer2026Notifications: 28_115
} as const;

/** Targets and deadlines. */
export const targets = {
  meanAnswerSecondsBelow: 10,
  answeredWithin30sPercent: 95,
  alarmDelayMedianSeconds: { emsATasks: 120, rescueATasks: 110, policeATasks: 165, socialBTasks: 450 },
  ericaAvailabilityPercent: 99.996,
  notificationsPerDutyFte: 6_100,
  costPerNotificationMaxEur: 25.4,
  costPerResidentMaxEur: 13.0,
  dutyStaffFte: 500,
  /** Mittari 5 "Tulevaisuuden teknologioiden hyödyntäminen": AI opportunities mapped, then piloted. */
  aiOpportunitiesMappedYear: 2026,
  aiPilotYear: 2027,
  realTimeTextDeadline: "2027-06-28",
  aiActHighRiskApplies: "2027-12-02"
} as const;

/** Productivity programme adjustment need (EUR thousand) from the performance agreement. */
export const productivityAdjustmentKEur: Record<2025 | 2026 | 2027 | 2028 | 2029, number> = {
  2025: 3_330,
  2026: 2_448,
  2027: 3_052,
  2028: 4_035,
  2029: 9_281
};

export const eCall = { unnecessaryNotificationShare: 0.8 } as const;

/** The six emergency response centres. */
export interface CentreInfo {
  id: "kerava" | "turku" | "pori" | "vaasa" | "kuopio" | "oulu";
  name: string;
  /** Latitude, longitude of the city (not the facility). */
  position: [number, number];
}

export const centres: readonly CentreInfo[] = [
  { id: "kerava", name: "Kerava", position: [60.4034, 25.1051] },
  { id: "turku", name: "Turku", position: [60.4518, 22.2666] },
  { id: "pori", name: "Pori", position: [61.4851, 21.7974] },
  { id: "vaasa", name: "Vaasa", position: [63.096, 21.6158] },
  { id: "kuopio", name: "Kuopio", position: [62.8924, 27.677] },
  { id: "oulu", name: "Oulu", position: [65.0121, 25.4651] }
];

/** Share of published volume per centre is NOT published; these illustrative catchment weights sum to 1 and must be replaced with routing data. */
export const illustrativeCentreWeights: Record<CentreInfo["id"], number> = {
  kerava: 0.36,
  turku: 0.13,
  pori: 0.08,
  vaasa: 0.1,
  kuopio: 0.14,
  oulu: 0.19
};

// --- Derived, cited arithmetic used by several labs -------------------------------------------

/** How far notifications per duty FTE (5,330) sit below the 6,100 steering target, as the uplift needed. */
export const throughputUpliftNeededPercent = (): number =>
  (targets.notificationsPerDutyFte / actual2025.notificationsPerDutyFte - 1) * 100;

/** Throughput uplift from a given reduction in handling time (e.g. 0.15 -> +17.6%). */
export const throughputUpliftFromHandlingReductionPercent = (reduction: number): number => {
  if (!(reduction >= 0 && reduction < 1)) throw new RangeError("reduction must be in [0, 1)");
  return (1 / (1 - reduction) - 1) * 100;
};

export const costOverCapPercent = (): number =>
  (actual2025.costPerNotificationEur / targets.costPerNotificationMaxEur - 1) * 100;

export const notBelongingSharePercent = (): number =>
  (actual2025.notBelongingToEmergencyNumber / actual2025.notifications) * 100;

export const interpretedLanguageSharePercent = (language: keyof typeof actual2025.interpreted.byLanguage): number =>
  (actual2025.interpreted.byLanguage[language] / actual2025.interpreted.calls) * 100;

/** Average operator time per notification implied by the published productivity (all work, not talk time). */
export const operatorSecondsPerNotification = (): number => 3600 / actualH12026.notificationsPerOperatorHour;

/** Illustrative annual operator hours released by a handling-time reduction on a given call volume. */
export const annualHoursReleased = (
  calls: number,
  baselineHandlingSeconds: number,
  reductionFraction: number
): number => (calls * baselineHandlingSeconds * reductionFraction) / 3600;

export const fteEquivalent = (hours: number, productiveHoursPerFte = 2_000): number => hours / productiveHoursPerFte;
