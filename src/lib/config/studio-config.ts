import type { DocumentType, EmploymentType } from "@/db/schema";
import {
  CHECKLIST_PRESETS,
  DOCUMENT_TYPE_LABELS,
  SHEET_SECTIONS,
  clientSurnameShort,
  splitCoupleNames,
  type SheetSection,
} from "@/lib/config/documents";

/** ID deterministico dello studio storico Euroansa Inzago (zero perdita dati). */
export const DEFAULT_EUROANSA_STUDIO_ID =
  "00000000-0000-4000-8000-000000000001";

export type StudioCustomConfig = {
  /** Nome cartella moduli studio (Euroansa Inzago = "EUROANSA", nuovi studi = "MODULI STUDIO" o custom) */
  officeFolderName?: string;
  /** Template sottocartelle pratica singola (placeholder: {COGNOME}, {CLIENTE}, {STUDIO}) */
  singleSubfoldersTemplate?: string[];
  /** Template sottocartelle pratica coppia (placeholder: {COGNOME_1}, {COGNOME_2}, {STUDIO}) */
  coupleSubfoldersTemplate?: string[];
  /** Elenco DocumentType abilitati per la checklist dello studio (vuoto/undefined = tutti) */
  enabledDocumentTypes?: DocumentType[];
  /** Etichette personalizzate per singoli tipi documento */
  customDocumentLabels?: Partial<Record<DocumentType, string>>;
  /** Preset checklist personalizzati per tipologia impiego */
  customPresets?: Partial<Record<EmploymentType, DocumentType[]>>;
  /** Nomi o slug banche abilitate dalla Centrale Operativa per lo studio (vuoto/undefined = tutte) */
  enabledBanks?: string[];
};

export const DEFAULT_EUROANSA_SINGLE_TEMPLATE = [
  "{COGNOME} DOC",
  "BANCA",
  "IMMOBILE",
  "EUROANSA",
];

export const DEFAULT_EUROANSA_COUPLE_TEMPLATE = [
  "{COGNOME_1} DOC",
  "{COGNOME_2} DOC",
  "BANCA",
  "IMMOBILE",
  "EUROANSA",
];

export const DEFAULT_STUDIO_SINGLE_TEMPLATE = [
  "{COGNOME} DOC",
  "BANCA",
  "IMMOBILE",
  "{STUDIO}",
];

export const DEFAULT_STUDIO_COUPLE_TEMPLATE = [
  "{COGNOME_1} DOC",
  "{COGNOME_2} DOC",
  "BANCA",
  "IMMOBILE",
  "{STUDIO}",
];

export function resolveStudioOfficeFolderName(
  config?: StudioCustomConfig | null,
  isDefaultEuroansa = false,
): string {
  const custom = config?.officeFolderName?.trim();
  if (custom) return custom;
  return isDefaultEuroansa ? "EUROANSA" : "MODULI STUDIO";
}

function dedupePreserveOrder(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = raw.replace(/[\\/]+/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Genera le sottocartelle iniziali di una pratica secondo la configurazione dello studio.
 * Per Euroansa Inzago preserva al 100% `{COGNOME} DOC`, `BANCA`, `IMMOBILE`, `EUROANSA`.
 */
export function resolveStudioStorageFolders(params: {
  config?: StudioCustomConfig | null;
  isDefaultEuroansa?: boolean;
  clientName: string;
  isCouple?: boolean;
  coApplicantName?: string | null;
}): string[] {
  const officeFolder = resolveStudioOfficeFolderName(
    params.config,
    Boolean(params.isDefaultEuroansa),
  );

  if (params.isCouple) {
    const { applicant1, applicant2 } = splitCoupleNames(
      params.clientName,
      params.coApplicantName,
    );
    const sur1 = clientSurnameShort(applicant1);
    const sur2 = clientSurnameShort(applicant2);
    const c1 = sur1 === sur2 ? `${sur1} 1` : sur1;
    const c2 = sur1 === sur2 ? `${sur2} 2` : sur2;

    const rawTemplate =
      params.config?.coupleSubfoldersTemplate &&
      params.config.coupleSubfoldersTemplate.length > 0
        ? params.config.coupleSubfoldersTemplate
        : params.isDefaultEuroansa
          ? DEFAULT_EUROANSA_COUPLE_TEMPLATE
          : DEFAULT_STUDIO_COUPLE_TEMPLATE;

    const expanded = rawTemplate.map((tpl) =>
      tpl
        .replace(/\{COGNOME_1\}/gi, c1)
        .replace(/\{COGNOME_2\}/gi, c2)
        .replace(/\{COGNOME\}/gi, c1)
        .replace(/\{CLIENTE\}/gi, c1)
        .replace(/\{STUDIO\}/gi, officeFolder),
    );
    return dedupePreserveOrder(expanded);
  }

  const sur = clientSurnameShort(params.clientName);
  const rawTemplate =
    params.config?.singleSubfoldersTemplate &&
    params.config.singleSubfoldersTemplate.length > 0
      ? params.config.singleSubfoldersTemplate
      : params.isDefaultEuroansa
        ? DEFAULT_EUROANSA_SINGLE_TEMPLATE
        : DEFAULT_STUDIO_SINGLE_TEMPLATE;

  const expanded = rawTemplate.map((tpl) =>
    tpl
      .replace(/\{COGNOME\}/gi, sur)
      .replace(/\{CLIENTE\}/gi, sur)
      .replace(/\{COGNOME_1\}/gi, sur)
      .replace(/\{STUDIO\}/gi, officeFolder),
  );
  return dedupePreserveOrder(expanded);
}

/**
 * Catalogo checklist documenti filtrato e personalizzato per lo studio.
 * Se `enabledDocumentTypes` è assente/vuoto, mantiene tutto il catalogo standard.
 */
export function buildStudioChecklistCatalog(
  config?: StudioCustomConfig | null,
): {
  sections: SheetSection[];
  labels: Record<DocumentType, string>;
  presets: Record<EmploymentType, DocumentType[]>;
  enabledTypes: Set<DocumentType>;
} {
  const customEnabled = config?.enabledDocumentTypes?.filter(Boolean) ?? [];
  const hasFilter = customEnabled.length > 0;
  const customSet = new Set<DocumentType>(customEnabled);
  const customLabels = config?.customDocumentLabels ?? {};

  const labels: Record<DocumentType, string> = { ...DOCUMENT_TYPE_LABELS };
  for (const [k, v] of Object.entries(customLabels)) {
    if (typeof v === "string" && v.trim()) {
      labels[k as DocumentType] = v.trim();
    }
  }

  const sections: SheetSection[] = [];
  const activeTypesSet = new Set<DocumentType>();

  for (const sec of SHEET_SECTIONS) {
    const items = sec.items
      .filter((item) =>
        hasFilter ? item.types.some((t) => customSet.has(t)) : true,
      )
      .map((item) => {
        const primary = item.types[0]!;
        const overrideLabel = customLabels[primary]?.trim();
        for (const t of item.types) activeTypesSet.add(t);
        return {
          label: overrideLabel || item.label,
          types: item.types,
        };
      });

    if (items.length > 0) {
      sections.push({
        title: sec.title,
        subtitle: sec.subtitle,
        items,
      });
    }
  }

  const presets: Record<EmploymentType, DocumentType[]> = {
    DIPENDENTE_INDETERMINATO: filterPreset(
      config?.customPresets?.DIPENDENTE_INDETERMINATO ??
        CHECKLIST_PRESETS.DIPENDENTE_INDETERMINATO,
      hasFilter ? activeTypesSet : null,
    ),
    PARTITA_IVA: filterPreset(
      config?.customPresets?.PARTITA_IVA ?? CHECKLIST_PRESETS.PARTITA_IVA,
      hasFilter ? activeTypesSet : null,
    ),
    PENSIONATO: filterPreset(
      config?.customPresets?.PENSIONATO ?? CHECKLIST_PRESETS.PENSIONATO,
      hasFilter ? activeTypesSet : null,
    ),
    ALTRO: filterPreset(
      config?.customPresets?.ALTRO ?? CHECKLIST_PRESETS.ALTRO,
      hasFilter ? activeTypesSet : null,
    ),
  };

  return {
    sections,
    labels,
    presets,
    enabledTypes: activeTypesSet,
  };
}

function filterPreset(
  list: DocumentType[],
  allowed: Set<DocumentType> | null,
): DocumentType[] {
  if (!allowed) return [...list];
  const filtered = list.filter((t) => allowed.has(t));
  return filtered.length > 0 ? filtered : [...allowed].slice(0, 2);
}
