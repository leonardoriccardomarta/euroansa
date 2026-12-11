/**
 * Motore deterministico di ispezione, incrocio Dossier Master e rendering PDF (pdf-lib):
 * - Supporta AcroForm interattivi (Richiedente, Cointestatario/Coppia, Garante/Terzi),
 *   PDF statici/scansioni con overlay testo + spunte crocette [X],
 *   controllo puntuale campo-per-campo (`enabled`: l'operatore decide quali spazi riempire e quali lasciare vuoti),
 *   e posizionamento proporzionale di firme autografe PNG trasparenti sopra le righe firma.
 */
import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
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

export interface DetectedPdfField {
  id: string;
  label: string;
  category: PdfFieldCategory;
  kind: "text" | "checkbox" | "radio" | "dropdown";
  source: "acroform" | "overlay";
  value: string;
  /** Se false, l'operatore ha scelto di NON compilare questo spazio sul PDF */
  enabled?: boolean;
  /** Se true, il sistema segnala all'operatore di verificare/decidere manualmente questo campo (es. Garante, crocette facoltative, dati mancanti) */
  needsManualReview?: boolean;
  reviewReason?: string;
  options?: string[];
  /** Pagina 1-based (per overlay statico o riferimento) */
  page?: number;
  /** Coordinate 0..1000 con origine in alto a sinistra */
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
  /** Coordinate 0..1000 con origine in alto a sinistra */
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
  enabled: boolean;
  /** Scala percentuale rispetto al riquadro (50..180, default 100) */
  scalePercent?: number;
  /** Offset fine in punti PDF (-100..+100) */
  offsetXPt?: number;
  offsetYPt?: number;
}

export interface AcroFormDescriptor {
  name: string;
  kind: "text" | "checkbox" | "radio" | "dropdown";
  options?: string[];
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

/**
 * Determina se un campo/crocetta richiede conferma manuale dell'operatore
 * (es. Garante, crocette facoltative marketing/opzioni, oppure spazio vuoto senza dato).
 */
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

  if (
    params.category === "Garante & Terzi" ||
    isGuarantorKeyword(lower)
  ) {
    return {
      // Se nella pratica/relazione c'è un garante ed è valorizzato lo pre-attiviamo ma chiediamo conferma;
      // se non c'è garante lo lasciamo disattivato (enabled=false) così l'operatore decide se attivarlo e compilarlo!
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

/**
 * Mappatura euristica deterministica istantanea per campi AcroForm
 * (Richiedente + Cointestatario + Garante + Immobile + Mutuo + Crocette CONSAP/IDD).
 */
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

  // 1. Garante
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

  // 2. Cointestatario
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

  // 3. Immobile e Catasto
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

  // 4. Mutuo, Banca, IBAN e Reddito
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

  // 5. Luogo e Data Firma / Operazione
  if (
    lower.includes("luogo_e_data") ||
    lower.includes("luogo_data")
  ) {
    return `${dossier.operation.signLocation || "INZAGO"}, ${dossier.operation.signDate}`;
  }
  if (lower.includes("luogo_firma") || lower === "luogo") {
    return dossier.operation.signLocation || "INZAGO";
  }
  if (
    lower.includes("data_firma") ||
    lower.includes("data_oggi") ||
    lower.includes("data_sottoscrizione") ||
    lower === "data"
  ) {
    return dossier.operation.signDate || undefined;
  }

  // 6. Richiedente Principale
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

/**
 * Ispeziona un PDF con `pdf-lib`:
 * - Estrae tutti i campi AcroForm (testo, checkbox/crocette, radio, dropdown) con valori euristici e flag di revisione manuale
 * - Estrae automaticamente eventuali widget AcroForm dedicati alla firma (PDFSignature o campi "firma_*") con le coordinate pagina 0..1000.
 */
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
          const pW = page.getWidth() || 595.28;
          const pH = page.getHeight() || 841.89;

          const xmin = Math.max(
            0,
            Math.min(1000, Math.round((rect.x / pW) * 1000)),
          );
          const xmax = Math.max(
            xmin + 30,
            Math.min(1000, Math.round(((rect.x + rect.width) / pW) * 1000)),
          );
          const ymin = Math.max(
            0,
            Math.min(
              1000,
              Math.round(((pH - (rect.y + rect.height)) / pH) * 1000),
            ),
          );
          const ymax = Math.max(
            ymin + 20,
            Math.min(1000, Math.round(((pH - rect.y) / pH) * 1000)),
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
 * Compila SOLO gli spazi e le crocette abilitati dall'operatore (`enabled !== false`),
 * e appone le firme PNG trasparenti proporzionate (Richiedente, Cointestatario, Garante) sopra le righe firma abilitate.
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
      // Se l'operatore ha disattivato lo spazio, lascialo completamente vuoto/intatto
      if (item.enabled === false) continue;

      const val = item.value?.trim() ?? "";
      if (!val && item.kind !== "checkbox") continue;

      try {
        const field = form.getFieldMaybe(item.id);
        if (!field) continue;

        if (field instanceof PDFTextField) {
          if (!val) continue;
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

  // 2. Campi Overlay su PDF statico / scansione (Testo + Crocette [X])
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

    const { width: pWidth, height: pHeight } = targetPage.getSize();
    const xmin = Math.max(0, Math.min(1000, item.xmin ?? 0));
    const ymin = Math.max(0, Math.min(1000, item.ymin ?? 0));
    const xmax = Math.max(xmin, Math.min(1000, item.xmax ?? xmin + 40));
    const ymax = Math.max(ymin, Math.min(1000, item.ymax ?? ymin + 14));

    if (item.kind === "checkbox") {
      const centerX = ((xmin + xmax) / 2 / 1000) * pWidth;
      const centerY = pHeight - ((ymin + ymax) / 2 / 1000) * pHeight;
      const boxSize = Math.max(
        8,
        Math.min(13, ((ymax - ymin) / 1000) * pHeight * 0.9),
      );
      targetPage.drawText("X", {
        x: Math.max(0, centerX - boxSize * 0.33),
        y: Math.max(0, centerY - boxSize * 0.36),
        size: boxSize,
        font: fontBold,
        color: rgb(0.07, 0.1, 0.2),
      });
      filledFieldsCount += 1;
      continue;
    }

    const x = Math.max(0, (xmin / 1000) * pWidth);
    const y = Math.max(0, pHeight - (ymax / 1000) * pHeight + 1.5);
    const size =
      item.fontSize && item.fontSize >= 6.5 && item.fontSize <= 15
        ? item.fontSize
        : 9.2;
    const textToDraw = sanitizeWinAnsiText(val);

    try {
      targetPage.drawText(textToDraw, {
        x,
        y,
        size,
        font,
        color: rgb(0.08, 0.11, 0.18),
      });
      filledFieldsCount += 1;
    } catch {
      targetPage.drawText(stripAccentsAscii(textToDraw), {
        x,
        y,
        size,
        font,
        color: rgb(0.08, 0.11, 0.18),
      });
      filledFieldsCount += 1;
    }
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

      const { width: pWidth, height: pHeight } = targetPage.getSize();
      const xmin = Math.max(0, Math.min(980, slot.xmin));
      const xmax = Math.max(xmin + 35, Math.min(1000, slot.xmax));
      const ymin = Math.max(0, Math.min(980, slot.ymin));
      const ymax = Math.max(ymin + 18, Math.min(1000, slot.ymax));

      const boxX = (xmin / 1000) * pWidth;
      const boxW = Math.max(48, ((xmax - xmin) / 1000) * pWidth);
      const boxBottomY = pHeight - (ymax / 1000) * pHeight;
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
        x: Math.max(4, Math.min(pWidth - 12, drawX)),
        y: Math.max(4, Math.min(pHeight - 12, drawY)),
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
