/**
 * Motore deterministico di ispezione, incrocio Dossier Master e rendering PDF (pdf-lib):
 * - Supporta AcroForm interattivi (Richiedente, Cointestatario/Coppia, Garante/Terzi),
 * - Supporta PDF statici/scansioni con 3 geometrie di precisione:
 *   1) "comb" ("quadretti" / caselle singole per lettera o cifra: 1 carattere centrato in ogni quadretto!)
 *   2) "box" (riquadro rettangolare chiuso con padding interno e auto-fit larghezza font)
 *   3) "line" (riga puntinata o spazio aperto allineato alla baseline)
 *   + spunte crocette [X] centrate nel quadratino,
 * - Usa il CropBox reale della pagina PDF così le coordinate 0..1000 combaciano 1:1 con pdf.js e con l'editor visivo drag-and-drop,
 * - Posizionamento proporzionale di firme autografe PNG trasparenti sopra le righe firma.
 */
import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFPage,
  PDFRadioGroup,
  PDFSignature,
  PDFTextField,
  StandardFonts,
  rgb,
} from "pdf-lib";
import type { PracticeMasterDossier } from "@/lib/pdf/dossier-aggregator";

export type PdfFieldCategory =
  | "Richiedente"
  | "Cointestatario"
  | "Garante & Terzi"
  | "Immobile"
  | "Mutuo & Reddito"
  | "Crocette & Consensi"
  | "Firma & Data";

export type PdfFieldLayout = "line" | "box" | "comb";

export interface DetectedPdfField {
  id: string;
  label: string;
  category: PdfFieldCategory;
  kind: "text" | "checkbox" | "radio" | "dropdown";
  source: "acroform" | "overlay";
  value: string;
  /** Geometria del campo su PDF statici: riga libera ("line"), riquadro ("box") o griglia a quadretti ("comb") */
  layout?: PdfFieldLayout;
  /** Numero di quadretti/caselle per singolo carattere quando layout === "comb" (es. 16 per CF, 5 per CAP, 27 per IBAN) */
  boxCount?: number;
  /** Centri orizzontali 0..1000 rilevati per ciascuna casella (es. |__|__| / |__|__| / |__|__|__|__ con spazi o barre in mezzo) */
  charPositions?: number[];
  /** Se true, ymax è stato agganciato al pixel esatto della riga stampata del PDF */
  snappedToBaseline?: boolean;
  /** Se false, l'operatore ha scelto di NON compilare questo spazio sul PDF */
  enabled?: boolean;
  /** Se true, il sistema segnala all'operatore di verificare/decidere manualmente questo campo */
  needsManualReview?: boolean;
  reviewReason?: string;
  options?: string[];
  /** Pagina 1-based (per overlay statico o riferimento) */
  page?: number;
  /** Coordinate 0..1000 con origine in alto a sinistra del CropBox visibile della pagina */
  xmin?: number;
  ymin?: number;
  xmax?: number;
  ymax?: number;
  fontSize?: number;
}

export type SignatureRole = "applicant" | "co_applicant" | "guarantor";

export interface DetectedSignatureSlot {
  id: string;
  label: string;
  role: SignatureRole;
  /** Pagina 1-based */
  page: number;
  /** Coordinate 0..1000 con origine in alto a sinistra del CropBox visibile */
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
  enabled: boolean;
  /** Scala percentuale rispetto al riquadro (50..180, default 100) */
  scalePercent?: number;
  /** Offset fine in punti PDF (-160..+160) */
  offsetXPt?: number;
  offsetYPt?: number;
}

export interface AcroFormDescriptor {
  name: string;
  kind: "text" | "checkbox" | "radio" | "dropdown";
  options?: string[];
}

/**
 * Soggetto per cui compilare il modulo PDF su pratiche di coppia:
 * - "both": pratica completa (Richiedente 1 + Cointestatario, per moduli bancari/cointestati)
 * - "applicant": modulo individuale compilato solo per il 1° Richiedente (es. Privacy #1)
 * - "co_applicant": modulo individuale compilato solo per il 2° Cointestatario (es. Privacy #2)
 */
export type CompileSubjectMode = "both" | "applicant" | "co_applicant";

/**
 * Costruisce il dossier effettivo in base al soggetto scelto dall'operatore.
 * Quando `mode === "co_applicant"`, i dati del Cointestatario vengono promossi in `applicant`
 * (e `coApplicant` rimosso) così qualsiasi modulo singolo (Privacy, Adeguata Verifica, Consenso CRIF)
 * viene compilato interamente a nome del Cointestatario.
 */
export function buildDossierForSubject(
  dossier: PracticeMasterDossier,
  mode: CompileSubjectMode,
  fallbackCoApplicantName?: string | null,
): PracticeMasterDossier {
  if (mode === "both") return dossier;

  if (mode === "applicant") {
    return {
      ...dossier,
      coApplicant: undefined,
    };
  }

  const co = dossier.coApplicant;
  if (!co) {
    const fallbackFull = (fallbackCoApplicantName || "").trim();
    if (!fallbackFull) return dossier;
    const parts = fallbackFull.split(/\s+/);
    const firstName = parts[0] || fallbackFull;
    const lastName = parts.slice(1).join(" ") || "";
    return {
      ...dossier,
      applicant: {
        ...dossier.applicant,
        firstName,
        lastName,
        fullName: fallbackFull,
        fiscalCode: "",
        birthDate: "",
        birthPlace: "",
        email: "",
        iban: "",
        identityDocument: {
          type: "",
          number: "",
          issuedBy: "",
          issueDate: "",
          expiryDate: "",
        },
        employment: {
          employer: "",
          contractType: "",
        },
      },
      coApplicant: undefined,
    };
  }

  const hasCoResidence = Boolean(
    co.residence &&
      (co.residence.street?.trim() ||
        co.residence.city?.trim() ||
        co.residence.fullAddress?.trim()),
  );
  const coRealEmail =
    co.email && !co.email.toLowerCase().includes("prontopratica.local")
      ? co.email
      : "";

  return {
    ...dossier,
    applicant: {
      firstName: co.firstName || "",
      lastName: co.lastName || "",
      fullName:
        co.fullName ||
        [co.firstName, co.lastName].filter(Boolean).join(" ").trim(),
      fiscalCode: co.fiscalCode || "",
      gender: co.gender || "M",
      birthDate: co.birthDate || "",
      birthPlace: co.birthPlace || "",
      citizenship: co.citizenship || "Italiana",
      email: coRealEmail,
      phone: co.phone || dossier.applicant.phone || "",
      residence:
        hasCoResidence && co.residence
          ? co.residence
          : dossier.applicant.residence,
      identityDocument: co.identityDocument ?? {
        type: "",
        number: "",
        issuedBy: "",
        issueDate: "",
        expiryDate: "",
      },
      maritalStatus: dossier.applicant.maritalStatus,
      maritalRegime: dossier.applicant.maritalRegime,
      profession: co.profession || "",
      iban: "",
      employment: co.employment ?? {
        employer: "",
        contractType: "",
      },
    },
    coApplicant: undefined,
    loan: {
      ...dossier.loan,
      ...(co.netMonthlyIncome && co.netMonthlyIncome > 0
        ? { netMonthlyIncome: co.netMonthlyIncome }
        : {}),
    },
  };
}

/**
 * Calcola la dimensione effettiva in punti PDF (pt) di un campo, identica tra
 * l'editor interattivo in tempo reale ("Posiziona sul PDF") e il motore pdf-lib finale.
 */
export function resolveFieldEffectiveFontPt(
  field: Pick<
    DetectedPdfField,
    | "kind"
    | "layout"
    | "boxCount"
    | "charPositions"
    | "value"
    | "xmin"
    | "ymin"
    | "xmax"
    | "ymax"
    | "fontSize"
  >,
  pagePtWidth = 595.28,
  pagePtHeight = 841.89,
): number {
  if (field.fontSize && field.fontSize >= 5.5 && field.fontSize <= 24) {
    return Number(field.fontSize.toFixed(1));
  }

  const xmin = Math.max(0, Math.min(998, field.xmin ?? 100));
  const ymin = Math.max(0, Math.min(998, field.ymin ?? 100));
  const xmax = Math.max(xmin + 4, Math.min(1000, field.xmax ?? xmin + 120));
  const ymax = Math.max(ymin + 4, Math.min(1000, field.ymax ?? ymin + 22));

  const boxW = Math.max(6, ((xmax - xmin) / 1000) * pagePtWidth);
  const boxH = Math.max(6, ((ymax - ymin) / 1000) * pagePtHeight);

  if (field.kind === "checkbox") {
    return Number(
      Math.max(7.5, Math.min(13, Math.min(boxW, boxH) * 0.88)).toFixed(1),
    );
  }

  const hasCustomCharPositions = Boolean(
    field.charPositions && field.charPositions.length >= 2,
  );
  const isComb =
    hasCustomCharPositions ||
    field.layout === "comb" ||
    Boolean(field.boxCount && field.boxCount >= 2);

  if (isComb) {
    const count = hasCustomCharPositions
      ? field.charPositions!.length
      : Math.max(
          2,
          Math.min(
            50,
            Math.round(field.boxCount || field.value?.trim().length || 16),
          ),
        );
    const cellW = boxW / count;
    return Number(
      Math.max(6.8, Math.min(10.8, Math.min(cellW * 0.72, boxH * 0.68))).toFixed(
        1,
      ),
    );
  }

  return Number(Math.max(7.5, Math.min(10, boxH * 0.62)).toFixed(1));
}

function sanitizeWinAnsiText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...");
}

function stripAccentsAscii(input: string): string {
  return sanitizeWinAnsiText(input)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "");
}

/**
 * Normalizza una stringa per la stampa dentro una griglia a N quadretti ("comb"):
 * - Date DD/MM/YYYY in 8 quadretti -> DDMMYYYY (senza barre "/")
 * - Date DD/MM/YYYY in 6 quadretti -> DDMMYY
 * - Codice Fiscale (16), IBAN (>=22), CAP (5), Provincia (2) -> rimuove spazi/trattini e mette tutto MAIUSCOLO
 * - Nomi/Cognomi/Indirizzi in quadretti -> MAIUSCOLO mantenendo 1 spazio singolo tra parole (1 quadretto vuoto tra parole)
 */
export function normalizeValueForCombBoxes(
  rawValue: string,
  boxCount: number,
  label?: string,
): string {
  const trimmed = sanitizeWinAnsiText(rawValue ?? "").trim();
  if (!trimmed) return "";

  // Gestione automatica date con separatori dentro 8 o 6 quadretti continui
  const dateMatch = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dateMatch) {
    const dd = dateMatch[1]!.padStart(2, "0");
    const mm = dateMatch[2]!.padStart(2, "0");
    const yyyy = dateMatch[3]!;
    if (boxCount === 8 && yyyy.length === 4) {
      return `${dd}${mm}${yyyy}`;
    }
    if (boxCount === 6) {
      const yy = yyyy.length === 4 ? yyyy.slice(2) : yyyy.padStart(2, "0");
      return `${dd}${mm}${yy}`;
    }
  }

  const lowerLabel = (label ?? "").toLowerCase();
  const isCompactCode =
    boxCount === 16 ||
    boxCount >= 22 ||
    lowerLabel.includes("fiscale") ||
    lowerLabel.includes("iban") ||
    lowerLabel.includes("cap") ||
    lowerLabel.includes("provincia") ||
    lowerLabel.includes("telefono") ||
    lowerLabel.includes("cellulare") ||
    /\bcf\b/.test(lowerLabel);

  if (isCompactCode) {
    return trimmed.replace(/[\s\-./]+/g, "").toUpperCase();
  }

  return trimmed.replace(/\s+/g, " ").toUpperCase();
}

/**
 * Restituisce il rettangolo visibile reale della pagina (CropBox con fallback a MediaBox),
 * identico a quello renderizzato da pdf.js nel browser.
 */
function getVisiblePageBox(page: PDFPage): {
  x0: number;
  y0: number;
  width: number;
  height: number;
} {
  try {
    const crop = page.getCropBox();
    if (crop && crop.width > 0 && crop.height > 0) {
      return {
        x0: crop.x,
        y0: crop.y,
        width: crop.width,
        height: crop.height,
      };
    }
  } catch {
    // fallback to getSize
  }
  const sz = page.getSize();
  return { x0: 0, y0: 0, width: sz.width, height: sz.height };
}

export function isCheckboxTruthy(
  val: string | boolean | undefined | null,
): boolean {
  if (typeof val === "boolean") return val;
  if (!val) return false;
  const norm = String(val).trim().toLowerCase();
  return (
    norm === "true" ||
    norm === "1" ||
    norm === "si" ||
    norm === "sì" ||
    norm === "yes" ||
    norm === "x" ||
    norm === "checked"
  );
}

export function isSignatureFieldName(name: string): boolean {
  const lower = name.toLowerCase();
  if (
    lower.includes("luogo") ||
    lower.includes("data") ||
    lower.includes("citta") ||
    lower.includes("comune") ||
    lower.includes("date") ||
    lower.includes("place")
  ) {
    return false;
  }
  return (
    /(?:^|[_.\-\s])(firma|sottoscrizione|signature|sig)(?:$|[_.\-\s\d])/i.test(
      name,
    ) ||
    lower.startsWith("firma") ||
    lower.endsWith("firma")
  );
}

export function isGuarantorKeyword(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes("garant") ||
    lower.includes("fideiuss") ||
    lower.includes("terzo_datore") ||
    lower.includes("terzo datore") ||
    lower.includes("datore_ipoteca") ||
    lower.includes("coobbligat")
  );
}

export function inferSignatureRoleFromText(text: string): SignatureRole {
  const lower = text.toLowerCase();
  if (isGuarantorKeyword(lower)) {
    return "guarantor";
  }
  if (
    lower.includes("cointestat") ||
    lower.includes("coniuge") ||
    lower.includes("secondo richiedente") ||
    lower.includes("2° richiedente") ||
    lower.includes("richiedente 2") ||
    lower.includes("richiedente_2") ||
    lower.includes("co-obbligat")
  ) {
    return "co_applicant";
  }
  return "applicant";
}

export function inferCategoryAndLabel(
  rawName: string,
  kind?: AcroFormDescriptor["kind"],
): {
  category: PdfFieldCategory;
  label: string;
} {
  const lower = rawName.toLowerCase();
  const pretty = rawName
    .replace(/^overlay_\d+_/i, "")
    .replace(/[_.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const capitalized = pretty
    ? pretty.charAt(0).toUpperCase() + pretty.slice(1)
    : rawName;

  if (isGuarantorKeyword(lower)) {
    return { category: "Garante & Terzi", label: capitalized };
  }
  if (kind === "checkbox") {
    return { category: "Crocette & Consensi", label: capitalized };
  }
  if (
    lower.includes("cointestat") ||
    lower.includes("coniuge") ||
    lower.includes("richiedente_2") ||
    lower.includes("richiedente2") ||
    lower.includes("secondo richiedente") ||
    lower.includes("coapp")
  ) {
    return { category: "Cointestatario", label: capitalized };
  }
  if (
    lower.includes("immobile") ||
    lower.includes("foglio") ||
    lower.includes("particella") ||
    lower.includes("mappale") ||
    lower.includes("subalterno") ||
    lower.includes("catast") ||
    lower.includes("prezzo")
  ) {
    return { category: "Immobile", label: capitalized };
  }
  if (
    lower.includes("mutuo") ||
    lower.includes("rata") ||
    lower.includes("reddito") ||
    lower.includes("netto") ||
    lower.includes("banca") ||
    lower.includes("ltv") ||
    lower.includes("durata") ||
    lower.includes("tasso") ||
    lower.includes("iban") ||
    lower.includes("datore") ||
    lower.includes("impiego") ||
    lower.includes("professione")
  ) {
    return { category: "Mutuo & Reddito", label: capitalized };
  }
  if (
    lower.includes("firma") ||
    lower.includes("sottoscrizione") ||
    lower.includes("luogo_data") ||
    lower.includes("data_firma") ||
    lower.includes("luogo_firma") ||
    lower.includes("data_oggi")
  ) {
    return { category: "Firma & Data", label: capitalized };
  }
  if (
    lower.includes("privacy") ||
    lower.includes("consens") ||
    lower.includes("marketing") ||
    lower.includes("profilaz") ||
    lower.includes("under") ||
    lower.includes("acquist") ||
    lower.includes("prima_casa") ||
    lower.includes("finalita")
  ) {
    return { category: "Crocette & Consensi", label: capitalized };
  }
  return { category: "Richiedente", label: capitalized };
}

export function computeManualReviewInfo(params: {
  labelOrName: string;
  category: PdfFieldCategory;
  kind: DetectedPdfField["kind"];
  value: string;
  hasGuarantorInDossier: boolean;
}): {
  enabled: boolean;
  needsManualReview: boolean;
  reviewReason?: string;
} {
  const lower = params.labelOrName.toLowerCase();
  const val = params.value?.trim() ?? "";

  if (params.category === "Garante & Terzi" || isGuarantorKeyword(lower)) {
    return {
      enabled: Boolean(params.hasGuarantorInDossier && val.length > 0),
      needsManualReview: true,
      reviewReason: params.hasGuarantorInDossier
        ? "Garante rilevato nella Relazione: conferma se compilare questo spazio"
        : "Spazio Garante/Terzi: attiva e compila solo se è previsto un garante",
    };
  }

  if (params.kind === "checkbox") {
    const isDiscretionaryConsent =
      lower.includes("marketing") ||
      lower.includes("profilaz") ||
      lower.includes("terzi") ||
      lower.includes("commercial") ||
      lower.includes("facoltativ") ||
      lower.includes("polizza") ||
      lower.includes("assicuraz");
    if (isDiscretionaryConsent || !val || val === "false") {
      return {
        enabled: true,
        needsManualReview: true,
        reviewReason: isDiscretionaryConsent
          ? "Crocetta consenso/opzione facoltativa: scegli se barrare"
          : "Crocetta rilevata sul modulo: verifica se va barrata [X]",
      };
    }
    return {
      enabled: true,
      needsManualReview: false,
    };
  }

  if (!val) {
    return {
      enabled: true,
      needsManualReview: true,
      reviewReason:
        "Dato non presente nelle cartelle/relazione — compila a mano o lascia vuoto",
    };
  }

  return {
    enabled: true,
    needsManualReview: false,
  };
}

export function heuristicValueForAcroField(
  fieldName: string,
  kind: AcroFormDescriptor["kind"],
  dossier: PracticeMasterDossier,
): string | undefined {
  const lower = fieldName.toLowerCase();
  const isGuar = isGuarantorKeyword(lower);
  const isCoApp =
    !isGuar &&
    (lower.includes("cointestat") ||
      lower.includes("coniuge") ||
      lower.includes("richiedente_2") ||
      lower.includes("richiedente2") ||
      lower.includes("secondo_richiedente") ||
      lower.includes("coapp"));

  if (kind === "checkbox") {
    if (
      lower.includes("marketing") ||
      lower.includes("profilaz") ||
      lower.includes("commercial")
    ) {
      return "false";
    }
    if (lower.includes("acquist")) return "true";
    if (
      (lower.includes("under") ||
        lower.includes("36") ||
        lower.includes("giovane") ||
        lower.includes("priorit")) &&
      dossier.loan.isUnder36
    ) {
      return "true";
    }
    if (lower.includes("prima_casa")) return "true";
    return undefined;
  }

  if (isGuar) {
    const g = dossier.guarantor;
    if (!g) return undefined;
    if (
      lower.includes("nome_cognome") ||
      lower.includes("nome_e_cognome") ||
      lower.includes("nominativo") ||
      lower.includes("completo")
    ) {
      return g.fullName || undefined;
    }
    if (lower.includes("cognome")) return g.lastName || undefined;
    if (lower.includes("nome")) return g.firstName || undefined;
    if (lower.includes("fiscale") || lower.includes("cf")) {
      return g.fiscalCode || undefined;
    }
    if (lower.includes("data_nasc") || lower.includes("nascita_data")) {
      return g.birthDate || undefined;
    }
    if (lower.includes("luogo_nasc") || lower.includes("comune_nasc")) {
      return g.birthPlace || undefined;
    }
    if (lower.includes("tel") || lower.includes("cell")) {
      return g.phone || undefined;
    }
    if (lower.includes("mail")) {
      return g.email || undefined;
    }
    if (
      lower.includes("residen") ||
      lower.includes("indirizz") ||
      lower.includes("via")
    ) {
      return g.residence?.fullAddress || g.residence?.street || undefined;
    }
    if (lower.includes("citta") || lower.includes("comune")) {
      return g.residence?.city || undefined;
    }
    if (lower.includes("cap")) return g.residence?.cap || undefined;
    if (lower.includes("prov")) return g.residence?.province || undefined;
    return undefined;
  }

  if (isCoApp) {
    const co = dossier.coApplicant;
    if (!co) return undefined;
    if (
      lower.includes("nome_cognome") ||
      lower.includes("nome_e_cognome") ||
      lower.includes("nominativo") ||
      lower.includes("completo")
    ) {
      return co.fullName || undefined;
    }
    if (lower.includes("cognome")) return co.lastName || undefined;
    if (lower.includes("nome")) return co.firstName || undefined;
    if (lower.includes("fiscale") || lower.includes("cf")) {
      return co.fiscalCode || undefined;
    }
    if (lower.includes("data_nasc") || lower.includes("nascita_data")) {
      return co.birthDate || undefined;
    }
    if (lower.includes("luogo_nasc") || lower.includes("comune_nasc")) {
      return co.birthPlace || undefined;
    }
    if (lower.includes("sesso") || lower.includes("genere")) {
      return co.gender || undefined;
    }
    if (lower.includes("tel") || lower.includes("cell")) {
      return co.phone || undefined;
    }
    if (lower.includes("mail")) {
      return co.email || undefined;
    }
    if (
      lower.includes("citta_res") ||
      lower.includes("comune_res") ||
      (lower.includes("citta") && !lower.includes("nasc"))
    ) {
      return co.residence?.city || undefined;
    }
    if (lower.includes("cap")) return co.residence?.cap || undefined;
    if (lower.includes("prov")) return co.residence?.province || undefined;
    if (
      lower.includes("indirizz") ||
      lower.includes("residen") ||
      lower.includes("via")
    ) {
      return co.residence?.street || co.residence?.fullAddress || undefined;
    }
    if (lower.includes("num_doc") || lower.includes("numero_doc")) {
      return co.identityDocument?.number || undefined;
    }
    if (lower.includes("datore") || lower.includes("azienda")) {
      return co.employment?.employer || undefined;
    }
    return undefined;
  }

  if (lower.includes("foglio")) {
    return dossier.property.cadastralData.foglio || undefined;
  }
  if (lower.includes("particella") || lower.includes("mappale")) {
    return dossier.property.cadastralData.particella || undefined;
  }
  if (lower.includes("subalterno") || lower === "sub") {
    return dossier.property.cadastralData.subalterno || undefined;
  }
  if (lower.includes("categoria") && lower.includes("catast")) {
    return dossier.property.cadastralData.category || undefined;
  }
  if (
    lower.includes("indirizzo_immobile") ||
    lower.includes("via_immobile") ||
    lower.includes("ubicazione_immobile")
  ) {
    const addr = [
      dossier.property.address,
      dossier.property.civicNumber,
      dossier.property.city,
    ]
      .filter(Boolean)
      .join(", ");
    return addr || undefined;
  }
  if (lower.includes("comune_immobile") || lower.includes("citta_immobile")) {
    return dossier.property.city || undefined;
  }
  if (
    lower.includes("prezzo") ||
    lower.includes("valore_immobile") ||
    lower.includes("acquisto_importo")
  ) {
    return dossier.property.purchasePrice > 0
      ? String(dossier.property.purchasePrice)
      : undefined;
  }

  if (
    lower.includes("importo_mutuo") ||
    lower.includes("mutuo_richiesto") ||
    lower.includes("capitale_finanziato") ||
    lower === "importo"
  ) {
    return dossier.loan.requestedAmount > 0
      ? String(dossier.loan.requestedAmount)
      : undefined;
  }
  if (lower.includes("durata")) {
    return dossier.loan.durationYears > 0
      ? String(dossier.loan.durationYears)
      : undefined;
  }
  if (lower.includes("ltv")) {
    return dossier.loan.ltvPercentage > 0
      ? `${dossier.loan.ltvPercentage}%`
      : undefined;
  }
  if (lower.includes("tasso") && dossier.loan.rateType) {
    return dossier.loan.rateType;
  }
  if (lower.includes("iban") && dossier.applicant.iban) {
    return dossier.applicant.iban;
  }
  if (lower.includes("banca") || lower.includes("istituto")) {
    return dossier.loan.targetBank || undefined;
  }
  if (lower.includes("reddito") || lower.includes("stipendio_netto")) {
    return dossier.loan.netMonthlyIncome && dossier.loan.netMonthlyIncome > 0
      ? String(Math.round(dossier.loan.netMonthlyIncome))
      : undefined;
  }
  if (lower.includes("rata")) {
    return dossier.loan.maxInstallment && dossier.loan.maxInstallment > 0
      ? String(Math.round(dossier.loan.maxInstallment))
      : undefined;
  }

  if (lower.includes("luogo_e_data") || lower.includes("luogo_data")) {
    const loc = dossier.operation.signLocation?.trim();
    return loc
      ? `${loc}, ${dossier.operation.signDate}`
      : dossier.operation.signDate || undefined;
  }
  if (lower.includes("luogo_firma") || lower === "luogo") {
    return dossier.operation.signLocation?.trim() || undefined;
  }
  if (
    lower.includes("data_firma") ||
    lower.includes("data_oggi") ||
    lower.includes("data_sottoscrizione") ||
    lower === "data"
  ) {
    return dossier.operation.signDate || undefined;
  }

  const a = dossier.applicant;
  if (
    lower.includes("nome_cognome") ||
    lower.includes("nome_e_cognome") ||
    lower.includes("cognome_nome") ||
    lower.includes("nominativo") ||
    lower.includes("sottoscritto") ||
    lower.includes("cliente_nome_completo")
  ) {
    return a.fullName || undefined;
  }
  if (lower.includes("cognome")) return a.lastName || undefined;
  if (
    lower === "nome" ||
    lower.endsWith("_nome") ||
    lower.startsWith("nome_")
  ) {
    return a.firstName || undefined;
  }
  if (
    lower.includes("codice_fiscale") ||
    lower.includes("cod_fisc") ||
    lower === "cf" ||
    lower.endsWith("_cf")
  ) {
    return a.fiscalCode || undefined;
  }
  if (lower.includes("data_nasc") || lower.includes("nato_il")) {
    return a.birthDate || undefined;
  }
  if (
    lower.includes("luogo_nasc") ||
    lower.includes("comune_nasc") ||
    lower.includes("nato_a")
  ) {
    return a.birthPlace || undefined;
  }
  if (lower.includes("sesso") || lower.includes("genere")) {
    return a.gender || undefined;
  }
  if (lower.includes("cittadinanza")) {
    return a.citizenship || undefined;
  }
  if (lower.includes("stato_civile")) {
    return a.maritalStatus || undefined;
  }
  if (lower.includes("regime")) {
    return a.maritalRegime || undefined;
  }
  if (
    lower.includes("email") ||
    lower.includes("e_mail") ||
    lower.includes("posta_elettronica")
  ) {
    return a.email && !a.email.toLowerCase().includes("prontopratica.local")
      ? a.email
      : undefined;
  }
  if (
    lower.includes("cell") ||
    lower.includes("telefon") ||
    lower.includes("recapito") ||
    lower === "tel"
  ) {
    return a.phone || undefined;
  }
  if (
    lower.includes("citta_res") ||
    lower.includes("comune_res") ||
    (lower.includes("residente_a") && !lower.includes("via"))
  ) {
    return a.residence.city || undefined;
  }
  if (lower.includes("prov_res") || lower === "provincia") {
    return a.residence.province || undefined;
  }
  if (lower.includes("cap")) {
    return a.residence.cap || undefined;
  }
  if (
    lower.includes("indirizz") ||
    lower.includes("residen") ||
    lower.includes("via_piazza")
  ) {
    return a.residence.street || a.residence.fullAddress || undefined;
  }
  if (lower.includes("tipo_doc")) {
    return a.identityDocument.type || undefined;
  }
  if (lower.includes("num_doc") || lower.includes("numero_doc")) {
    return a.identityDocument.number || undefined;
  }
  if (lower.includes("ente_rilascio") || lower.includes("rilasciato_da")) {
    return a.identityDocument.issuedBy || undefined;
  }
  if (lower.includes("data_rilascio")) {
    return a.identityDocument.issueDate || undefined;
  }
  if (lower.includes("scadenza_doc") || lower.includes("data_scadenza")) {
    return a.identityDocument.expiryDate || undefined;
  }
  if (lower.includes("professione")) {
    return a.profession || undefined;
  }
  if (lower.includes("datore") || lower.includes("azienda")) {
    return a.employment.employer || undefined;
  }

  return undefined;
}

export async function inspectAcroFormAndHeuristicMap(
  pdfBytes: Uint8Array | Buffer,
  dossier: PracticeMasterDossier,
): Promise<{
  pageCount: number;
  descriptors: AcroFormDescriptor[];
  initialFields: DetectedPdfField[];
  acroSignatureSlots: DetectedSignatureSlot[];
}> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  const form = pdfDoc.getForm();
  let rawFields: ReturnType<typeof form.getFields> = [];
  try {
    rawFields = form.getFields();
  } catch {
    rawFields = [];
  }

  const descriptors: AcroFormDescriptor[] = [];
  const initialFields: DetectedPdfField[] = [];
  const acroSignatureSlots: DetectedSignatureSlot[] = [];
  const hasGuarantor = Boolean(dossier.guarantor?.fullName);

  for (const field of rawFields) {
    const name = field.getName();

    if (field instanceof PDFSignature || isSignatureFieldName(name)) {
      try {
        const widgets = field.acroField.getWidgets();
        for (let wIdx = 0; wIdx < widgets.length; wIdx++) {
          const w = widgets[wIdx]!;
          const rect = w.getRectangle();
          const pageRef = w.P();
          let pageIdx = 0;
          if (pageRef) {
            const found = pages.findIndex((p) => p.ref === pageRef);
            if (found >= 0) pageIdx = found;
          }
          const page = pages[pageIdx];
          if (!page) continue;
          const vbox = getVisiblePageBox(page);
          const pW = vbox.width || 595.28;
          const pH = vbox.height || 841.89;

          const xmin = Math.max(
            0,
            Math.min(1000, Math.round(((rect.x - vbox.x0) / pW) * 1000)),
          );
          const xmax = Math.max(
            xmin + 30,
            Math.min(
              1000,
              Math.round(((rect.x - vbox.x0 + rect.width) / pW) * 1000),
            ),
          );
          const ymin = Math.max(
            0,
            Math.min(
              1000,
              Math.round(
                ((pH - (rect.y - vbox.y0 + rect.height)) / pH) * 1000,
              ),
            ),
          );
          const ymax = Math.max(
            ymin + 20,
            Math.min(
              1000,
              Math.round(((pH - (rect.y - vbox.y0)) / pH) * 1000),
            ),
          );

          const role = inferSignatureRoleFromText(name);
          const meta = inferCategoryAndLabel(name);
          const defaultLabel =
            role === "guarantor"
              ? "Firma Garante"
              : role === "co_applicant"
                ? "Firma Cointestatario"
                : "Firma Richiedente";
          acroSignatureSlots.push({
            id: `acro_sig_${acroSignatureSlots.length + 1}`,
            label: meta.label || defaultLabel,
            role,
            page: pageIdx + 1,
            xmin,
            ymin,
            xmax,
            ymax,
            enabled: role === "guarantor" ? hasGuarantor : true,
            scalePercent: 100,
            offsetXPt: 0,
            offsetYPt: 0,
          });
        }
      } catch {
        // ignore malformed widget
      }
      continue;
    }

    let kind: AcroFormDescriptor["kind"] = "text";
    let options: string[] | undefined;

    if (field instanceof PDFCheckBox) {
      kind = "checkbox";
    } else if (field instanceof PDFRadioGroup) {
      kind = "radio";
      try {
        options = field.getOptions();
      } catch {}
    } else if (field instanceof PDFDropdown) {
      kind = "dropdown";
      try {
        options = field.getOptions();
      } catch {}
    } else if (field instanceof PDFTextField) {
      kind = "text";
    } else {
      continue;
    }

    descriptors.push({ name, kind, options });
    const heuristicVal = heuristicValueForAcroField(name, kind, dossier) ?? "";
    const meta = inferCategoryAndLabel(name, kind);
    const review = computeManualReviewInfo({
      labelOrName: name,
      category: meta.category,
      kind,
      value: heuristicVal,
      hasGuarantorInDossier: hasGuarantor,
    });

    initialFields.push({
      id: name,
      label: meta.label,
      category: meta.category,
      kind,
      source: "acroform",
      value: heuristicVal,
      enabled: review.enabled,
      needsManualReview: review.needsManualReview,
      reviewReason: review.reviewReason,
      options,
    });
  }

  return {
    pageCount: pages.length,
    descriptors,
    initialFields,
    acroSignatureSlots,
  };
}

/**
 * Rendering deterministico ultra-rapido (< 200ms, zero AI):
 * - Allineato al CropBox reale della pagina PDF
 * - Gestione nativa delle griglie a quadretti ("comb" + `boxCount`: 1 carattere centrato in ogni quadretto!)
 * - Auto-fit larghezza testo nei riquadri chiusi ("box") per evitare sbordature
 * - Crocette [X] centrate nel quadratino e firme PNG trasparenti proporzionate.
 */
export async function renderPdfWithFieldsAndSignatures(params: {
  pdfBytes: Uint8Array | Buffer;
  fields: DetectedPdfField[];
  signatureSlots?: DetectedSignatureSlot[];
  applicantSignaturePngBase64?: string | null;
  coApplicantSignaturePngBase64?: string | null;
  guarantorSignaturePngBase64?: string | null;
  flatten?: boolean;
}): Promise<{
  pdfBytes: Uint8Array;
  filledFieldsCount: number;
  stampedSignaturesCount: number;
}> {
  const pdfDoc = await PDFDocument.load(params.pdfBytes, {
    ignoreEncryption: true,
  });
  const pages = pdfDoc.getPages();
  const form = pdfDoc.getForm();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let filledFieldsCount = 0;

  // 1. Campi AcroForm
  const acroFields = params.fields.filter((f) => f.source === "acroform");
  if (acroFields.length > 0) {
    for (const item of acroFields) {
      if (item.enabled === false) continue;

      const val = item.value?.trim() ?? "";
      if (!val && item.kind !== "checkbox") continue;

      try {
        const field = form.getFieldMaybe(item.id);
        if (!field) continue;

        if (field instanceof PDFTextField) {
          if (!val) continue;
          if (item.fontSize && item.fontSize >= 5.5 && item.fontSize <= 24) {
            try {
              field.setFontSize(item.fontSize);
            } catch {}
          }
          const clean = sanitizeWinAnsiText(val);
          try {
            field.setText(clean);
          } catch {
            field.setText(stripAccentsAscii(clean));
          }
          filledFieldsCount += 1;
        } else if (field instanceof PDFCheckBox) {
          if (isCheckboxTruthy(val)) {
            field.check();
            filledFieldsCount += 1;
          } else {
            field.uncheck();
          }
        } else if (field instanceof PDFRadioGroup) {
          if (!val) continue;
          try {
            field.select(val);
            filledFieldsCount += 1;
          } catch {}
        } else if (field instanceof PDFDropdown) {
          if (!val) continue;
          try {
            field.select(val);
            filledFieldsCount += 1;
          } catch {}
        }
      } catch {
        // skip single incompatible field
      }
    }

    if (params.flatten !== false) {
      try {
        form.flatten();
      } catch {
        // ignore flatten warning on non-standard PDFs
      }
    }
  }

  // 2. Campi Overlay su PDF statico / scansione (Quadretti "comb" + Riquadri "box" + Righe "line" + Crocette [X])
  const overlayFields = params.fields.filter((f) => f.source === "overlay");
  for (const item of overlayFields) {
    if (item.enabled === false) continue;

    const val = item.value?.trim() ?? "";
    if (!val) continue;
    if (item.kind === "checkbox" && !isCheckboxTruthy(val)) continue;

    const pageIndex = Math.max(
      0,
      Math.min(pages.length - 1, (item.page ?? 1) - 1),
    );
    const targetPage = pages[pageIndex];
    if (!targetPage) continue;

    const { x0, y0, width: pWidth, height: pHeight } =
      getVisiblePageBox(targetPage);
    const xmin = Math.max(0, Math.min(998, item.xmin ?? 0));
    const ymin = Math.max(0, Math.min(998, item.ymin ?? 0));
    const xmax = Math.max(xmin + 4, Math.min(1000, item.xmax ?? xmin + 40));
    const ymax = Math.max(ymin + 4, Math.min(1000, item.ymax ?? ymin + 14));

    const boxLeftX = x0 + (xmin / 1000) * pWidth;
    const boxRightX = x0 + (xmax / 1000) * pWidth;
    const boxTopY = y0 + pHeight - (ymin / 1000) * pHeight;
    const boxBottomY = y0 + pHeight - (ymax / 1000) * pHeight;
    const boxW = Math.max(6, boxRightX - boxLeftX);
    const boxH = Math.max(6, boxTopY - boxBottomY);

    // 2A. Crocetta [X] centrata esattamente nel quadratino
    if (item.kind === "checkbox") {
      const centerX = (boxLeftX + boxRightX) / 2;
      const centerY = (boxBottomY + boxTopY) / 2;
      const markSize =
        item.fontSize && item.fontSize >= 5.5 && item.fontSize <= 24
          ? item.fontSize
          : Math.max(7.5, Math.min(13, Math.min(boxW, boxH) * 0.88));
      const xGlyphW = fontBold.widthOfTextAtSize("X", markSize);
      targetPage.drawText("X", {
        x: Math.max(x0, centerX - xGlyphW / 2),
        y: Math.max(y0, centerY - markSize * 0.36),
        size: markSize,
        font: fontBold,
        color: rgb(0.06, 0.09, 0.18),
      });
      filledFieldsCount += 1;
      continue;
    }

    // 2B. Griglia a QUADRETTI ("comb" oppure `charPositions` rilevati per |__|__| / |__|__| / |__|__|__|__)
    const hasCustomCharPositions = Boolean(
      item.charPositions && item.charPositions.length >= 2,
    );
    const isComb =
      hasCustomCharPositions ||
      item.layout === "comb" ||
      Boolean(item.boxCount && item.boxCount >= 2);
    if (isComb) {
      const count = hasCustomCharPositions
        ? item.charPositions!.length
        : Math.max(
            2,
            Math.min(50, Math.round(item.boxCount || val.length || 16)),
          );
      const normalized = normalizeValueForCombBoxes(val, count, item.label);
      const chars = Array.from(normalized).slice(0, count);
      if (chars.length === 0) continue;

      const cellW = boxW / count;
      const combSize =
        item.fontSize && item.fontSize >= 5.5 && item.fontSize <= 24
          ? item.fontSize
          : Math.max(6.8, Math.min(10.8, Math.min(cellW * 0.72, boxH * 0.68)));
      // Se agganciato a riga aperta |__|__|, appoggia 1.8pt sopra la riga; se box chiuso centra verticalmente
      const baselineY = Math.max(
        y0,
        item.snappedToBaseline
          ? boxBottomY + 1.8
          : boxBottomY + Math.max(1.8, (boxH - combSize * 0.72) / 2),
      );

      for (let i = 0; i < chars.length; i++) {
        const rawCh = chars[i]!;
        if (!rawCh.trim()) continue;
        let ch = sanitizeWinAnsiText(rawCh);
        let chW = 0;
        try {
          chW = font.widthOfTextAtSize(ch, combSize);
        } catch {
          ch = stripAccentsAscii(ch);
          if (!ch) continue;
          chW = font.widthOfTextAtSize(ch, combSize);
        }
        const cellCenterX = hasCustomCharPositions
          ? x0 + (item.charPositions![i]! / 1000) * pWidth
          : boxLeftX + (i + 0.5) * cellW;
        const drawX = Math.max(x0, cellCenterX - chW / 2);
        targetPage.drawText(ch, {
          x: drawX,
          y: baselineY,
          size: combSize,
          font,
          color: rgb(0.07, 0.1, 0.18),
        });
      }
      filledFieldsCount += 1;
      continue;
    }

    // 2C. Campo Testo Standard ("box" chiuso o "line" puntinata) con auto-fit per non sbordare
    let size =
      item.fontSize && item.fontSize >= 5.5 && item.fontSize <= 24
        ? item.fontSize
        : Math.max(7.5, Math.min(10, boxH * 0.62));
    let textToDraw = sanitizeWinAnsiText(val);
    let safeFontCheck = true;
    try {
      font.widthOfTextAtSize(textToDraw, size);
    } catch {
      textToDraw = stripAccentsAscii(textToDraw);
      safeFontCheck = Boolean(textToDraw);
    }
    if (!safeFontCheck || !textToDraw) continue;

    const padLeft = item.layout === "box" ? 2.5 : 1.0;
    const maxAvailW = Math.max(18, boxW - padLeft - 1.5);
    if (!item.fontSize) {
      while (
        size > 6.2 &&
        font.widthOfTextAtSize(textToDraw, size) > maxAvailW
      ) {
        size -= 0.35;
      }
    }

    const drawX = Math.max(x0, boxLeftX + padLeft);
    const drawY =
      item.layout === "box" && !item.snappedToBaseline
        ? Math.max(
            y0,
            boxBottomY + Math.max(2.0, (boxH - size * 0.72) * 0.38),
          )
        : Math.max(y0, boxBottomY + (item.snappedToBaseline ? 1.2 : 2.0));

    targetPage.drawText(textToDraw, {
      x: drawX,
      y: drawY,
      size,
      font,
      color: rgb(0.08, 0.11, 0.18),
    });
    filledFieldsCount += 1;
  }

  // 3. Stampa Firme PNG Trasparenti negli slot abilitati (Richiedente, Cointestatario, Garante)
  let stampedSignaturesCount = 0;
  const activeSlots = (params.signatureSlots ?? []).filter((s) => s.enabled);

  if (activeSlots.length > 0) {
    type EmbeddedPng = Awaited<ReturnType<typeof pdfDoc.embedPng>>;
    const embeddedByRole: Partial<Record<SignatureRole, EmbeddedPng>> = {};

    const tryEmbed = async (role: SignatureRole, b64?: string | null) => {
      if (!b64?.trim()) return;
      try {
        const cleanB64 = b64.trim().replace(/^data:image\/png;base64,/, "");
        embeddedByRole[role] = await pdfDoc.embedPng(
          Buffer.from(cleanB64, "base64"),
        );
      } catch (err) {
        console.warn(`[pdf-compiler-engine] embedPng ${role} error:`, err);
      }
    };

    await tryEmbed("applicant", params.applicantSignaturePngBase64);
    await tryEmbed("co_applicant", params.coApplicantSignaturePngBase64);
    await tryEmbed("guarantor", params.guarantorSignaturePngBase64);

    for (const slot of activeSlots) {
      const img = embeddedByRole[slot.role];
      if (!img) continue;

      const pageIndex = Math.max(
        0,
        Math.min(pages.length - 1, (slot.page ?? 1) - 1),
      );
      const targetPage = pages[pageIndex];
      if (!targetPage) continue;

      const { x0, y0, width: pWidth, height: pHeight } =
        getVisiblePageBox(targetPage);
      const xmin = Math.max(0, Math.min(980, slot.xmin));
      const xmax = Math.max(xmin + 35, Math.min(1000, slot.xmax));
      const ymin = Math.max(0, Math.min(980, slot.ymin));
      const ymax = Math.max(ymin + 18, Math.min(1000, slot.ymax));

      const boxX = x0 + (xmin / 1000) * pWidth;
      const boxW = Math.max(48, ((xmax - xmin) / 1000) * pWidth);
      const boxBottomY = y0 + pHeight - (ymax / 1000) * pHeight;
      const boxH = Math.max(22, ((ymax - ymin) / 1000) * pHeight);

      const scaleFactor = Math.max(
        0.4,
        Math.min(2.2, (slot.scalePercent ?? 100) / 100),
      );
      const baseScale = Math.min(boxW / img.width, boxH / img.height);
      const drawW = img.width * baseScale * scaleFactor;
      const drawH = img.height * baseScale * scaleFactor;

      const drawX = boxX + (boxW - drawW) / 2 + (slot.offsetXPt ?? 0);
      const drawY =
        boxBottomY +
        Math.max(-2, (boxH - drawH) * 0.15) +
        (slot.offsetYPt ?? 0);

      targetPage.drawImage(img, {
        x: Math.max(x0 + 2, Math.min(x0 + pWidth - 10, drawX)),
        y: Math.max(y0 + 2, Math.min(y0 + pHeight - 10, drawY)),
        width: drawW,
        height: drawH,
      });
      stampedSignaturesCount += 1;
    }
  }

  const outBytes = await pdfDoc.save();
  return {
    pdfBytes: outBytes,
    filledFieldsCount,
    stampedSignaturesCount,
  };
}
