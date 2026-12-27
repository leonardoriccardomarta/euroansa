"use server";

import { GoogleGenAI, Type } from "@google/genai";
import { and, desc, eq } from "drizzle-orm";
import JSZip from "jszip";
import { revalidatePath } from "next/cache";
import * as XLSX from "xlsx";
import { db } from "@/db";
import {
  bankPolicies,
  globalBankCatalog,
  studios,
  type BankPolicyRow,
  type BankScoringRules,
} from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { getEffectiveBankSeedsForStudio } from "@/lib/banks/ensure-seed";
import { resolveBankScoringRules } from "@/lib/banks/policy-rules";
import { sanitizeBankTextForNationalCatalog } from "@/lib/banks/seed-policies";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  type StudioCustomConfig,
} from "@/lib/config/studio-config";
import { ensureSchema } from "@/lib/db/ensure-schema";

export type BankCatalogUpdateReportItem = {
  slug: string;
  bankName: string;
  isNewBank: boolean;
  changeSummary: string;
  studiosUpdated: number;
};

export type IngestBankPolicyResult =
  | {
      ok: true;
      hasUsefulUpdates: boolean;
      explanation: string;
      updatedBanks: BankCatalogUpdateReportItem[];
    }
  | { error: string };

function resolveGeminiModels(): string[] {
  const preferred = process.env.GEMINI_MODEL?.trim();
  const fallbacks = [
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.5-flash",
  ];
  return [...new Set(preferred ? [preferred, ...fallbacks] : fallbacks)];
}

function slugifyBankName(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "banca"
  );
}

async function extractFilePayloadForGemini(file: File): Promise<{
  textChunk?: string;
  inlinePart?: { mimeType: string; data: string };
}> {
  const nameLower = file.name.toLowerCase();
  const mime = (file.type || "").toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());

  // Excel / CSV / ODS
  if (
    nameLower.endsWith(".xlsx") ||
    nameLower.endsWith(".xls") ||
    nameLower.endsWith(".ods") ||
    mime.includes("spreadsheet") ||
    mime.includes("excel")
  ) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheetsText: string[] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const csv = XLSX.utils.sheet_to_csv(sheet, { FS: "\t", blankrows: false });
      if (csv.trim()) {
        sheetsText.push(`### FOGLIO: ${sheetName}\n${csv.trim()}`);
      }
    }
    return {
      textChunk: `FILE EXCEL (${file.name}):\n${sheetsText.join("\n\n").slice(0, 90000)}`,
    };
  }

  // Word DOCX
  if (
    nameLower.endsWith(".docx") ||
    mime.includes("wordprocessingml")
  ) {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file("word/document.xml")?.async("string");
    if (docXml) {
      const extracted = docXml
        .replace(/<\/w:p>/g, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      return {
        textChunk: `DOCUMENTO WORD (${file.name}):\n${extracted.slice(0, 90000)}`,
      };
    }
  }

  // Testo / CSV / Markdown / JSON
  if (
    nameLower.endsWith(".txt") ||
    nameLower.endsWith(".csv") ||
    nameLower.endsWith(".tsv") ||
    nameLower.endsWith(".md") ||
    nameLower.endsWith(".json") ||
    mime.startsWith("text/")
  ) {
    return {
      textChunk: `FILE TESTO (${file.name}):\n${buffer.toString("utf-8").slice(0, 90000)}`,
    };
  }

  // PDF o Immagini → invio multimodale nativo a Gemini
  const effectiveMime =
    nameLower.endsWith(".pdf") || mime === "application/pdf"
      ? "application/pdf"
      : mime.startsWith("image/")
        ? mime
        : "application/pdf";

  return {
    inlinePart: {
      mimeType: effectiveMime,
      data: buffer.toString("base64"),
    },
  };
}

function sanitizeScoringPatch(
  raw: Record<string, unknown> | null | undefined,
): Partial<BankScoringRules> | null {
  if (!raw || typeof raw !== "object") return null;
  const patch: Partial<BankScoringRules> = {};

  if (raw.formula === "GROSS_RATIO" || raw.formula === "NET_AVAILABLE_RATIO") {
    patch.formula = raw.formula;
  }
  const normRatio = (v: unknown): number | undefined => {
    if (typeof v !== "number" || Number.isNaN(v) || v <= 0) return undefined;
    const r = v > 1 ? v / 100 : v;
    return r >= 0.18 && r <= 0.6 ? Math.round(r * 1000) / 1000 : undefined;
  };
  const rr1 = normRatio(raw.maxRrSingle);
  if (rr1 !== undefined) patch.maxRrSingle = rr1;
  const rr2 = normRatio(raw.maxRrCouple);
  if (rr2 !== undefined) patch.maxRrCouple = rr2;
  const rrH = normRatio(raw.maxRrHighLtv);
  if (rrH !== undefined) patch.maxRrHighLtv = rrH;

  if (typeof raw.maxLtvStandard === "number" && raw.maxLtvStandard >= 50 && raw.maxLtvStandard <= 100) {
    patch.maxLtvStandard = Math.round(raw.maxLtvStandard);
  }
  if (
    typeof raw.maxLtvGuaranteed === "number" &&
    raw.maxLtvGuaranteed >= 50 &&
    raw.maxLtvGuaranteed <= 100
  ) {
    patch.maxLtvGuaranteed = Math.round(raw.maxLtvGuaranteed);
  }
  if (
    typeof raw.maxDurationYears === "number" &&
    raw.maxDurationYears >= 10 &&
    raw.maxDurationYears <= 45
  ) {
    patch.maxDurationYears = Math.round(raw.maxDurationYears);
  }
  if (
    typeof raw.maxAgeAtMaturity === "number" &&
    raw.maxAgeAtMaturity >= 65 &&
    raw.maxAgeAtMaturity <= 90
  ) {
    patch.maxAgeAtMaturity = Math.round(raw.maxAgeAtMaturity);
  }
  if (typeof raw.subsistence1 === "number" && raw.subsistence1 >= 400 && raw.subsistence1 <= 2500) {
    patch.subsistence1 = Math.round(raw.subsistence1);
  }
  if (typeof raw.subsistence2 === "number" && raw.subsistence2 >= 500 && raw.subsistence2 <= 3500) {
    patch.subsistence2 = Math.round(raw.subsistence2);
  }
  if (typeof raw.indicativeTan === "number" && raw.indicativeTan > 0) {
    const tan = raw.indicativeTan > 0.25 ? raw.indicativeTan / 100 : raw.indicativeTan;
    if (tan >= 0.005 && tan <= 0.15) {
      patch.indicativeTan = Math.round(tan * 10000) / 10000;
    }
  }
  const tw = normRatio(raw.tempContractWeight);
  if (tw !== undefined) {
    patch.tempContractWeight = tw;
  } else if (raw.tempContractWeight === 0) {
    patch.tempContractWeight = 0;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

function mergeBankRows(
  existingRows: BankPolicyRow[],
  incomingRows: BankPolicyRow[],
): BankPolicyRow[] {
  const result = existingRows.map((r) => ({ ...r }));
  for (const inc of incomingRows) {
    const cleanLabel = inc.label?.trim().toUpperCase();
    const cleanValue = sanitizeBankTextForNationalCatalog(inc.value);
    if (!cleanLabel || !cleanValue) continue;
    const idx = result.findIndex(
      (r) => r.label.trim().toUpperCase() === cleanLabel,
    );
    if (idx >= 0) {
      result[idx] = { label: result[idx]!.label, value: cleanValue };
    } else {
      result.push({ label: cleanLabel, value: cleanValue });
    }
  }
  return result;
}

const updateResponseSchema = {
  type: Type.OBJECT,
  properties: {
    hasUsefulUpdates: { type: Type.BOOLEAN },
    explanation: { type: Type.STRING },
    updates: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          slug: { type: Type.STRING },
          bankName: { type: Type.STRING },
          isNewBank: { type: Type.BOOLEAN },
          changeSummary: { type: Type.STRING },
          updatedSummary: { type: Type.STRING, nullable: true },
          rowsToUpsert: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ["label", "value"],
            },
          },
          detailNotesToAppend: { type: Type.STRING, nullable: true },
          scoringRulesPatch: {
            type: Type.OBJECT,
            nullable: true,
            properties: {
              formula: { type: Type.STRING, nullable: true },
              maxRrSingle: { type: Type.NUMBER, nullable: true },
              maxRrCouple: { type: Type.NUMBER, nullable: true },
              maxRrHighLtv: { type: Type.NUMBER, nullable: true },
              maxLtvStandard: { type: Type.NUMBER, nullable: true },
              maxLtvGuaranteed: { type: Type.NUMBER, nullable: true },
              maxDurationYears: { type: Type.NUMBER, nullable: true },
              maxAgeAtMaturity: { type: Type.NUMBER, nullable: true },
              subsistence1: { type: Type.NUMBER, nullable: true },
              subsistence2: { type: Type.NUMBER, nullable: true },
              indicativeTan: { type: Type.NUMBER, nullable: true },
              tempContractWeight: { type: Type.NUMBER, nullable: true },
            },
          },
        },
        required: [
          "slug",
          "bankName",
          "isNewBank",
          "changeSummary",
          "rowsToUpsert",
        ],
      },
    },
  },
  required: ["hasUsefulUpdates", "explanation", "updates"],
};

export async function ingestBankPolicyUpdateAction(
  formData: FormData,
): Promise<IngestBankPolicyResult> {
  const session = await requireSession();
  if (session.role !== "SUPER_ADMIN") {
    return { error: "Operazione riservata alla Centrale Super-Admin." };
  }

  await ensureSchema();

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { error: "Servizio di analisi non configurato sul server." };
  }

  const rawFiles = formData.getAll("files") as File[];
  const validFiles = rawFiles.filter((f) => f && typeof f.size === "number" && f.size > 0);
  const freeText = String(formData.get("notes") ?? "").trim();

  if (validFiles.length === 0 && !freeText) {
    return {
      error: "Carica almeno un file (PDF, Excel, Word, immagine, CSV) oppure incolla una comunicazione.",
    };
  }

  // Carica stato attuale del catalogo nazionale
  const currentCatalog = await getEffectiveBankSeedsForStudio("national-catalog");
  const catalogContext = currentCatalog.map((b) => ({
    slug: b.slug,
    bankName: b.bankName,
    summary: b.summary,
    rowLabels: b.rows.map((r) => r.label),
    currentScoring: resolveBankScoringRules(b),
  }));

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  const sourceNames: string[] = [];

  for (const file of validFiles) {
    sourceNames.push(file.name);
    try {
      const payload = await extractFilePayloadForGemini(file);
      if (payload.textChunk) {
        parts.push({ text: payload.textChunk });
      } else if (payload.inlinePart) {
        parts.push({ inlineData: payload.inlinePart });
      }
    } catch (err) {
      return {
        error: `Impossibile leggere il file "${file.name}": ${
          err instanceof Error ? err.message : String(err)
        }`,
      };
    }
  }

  if (freeText) {
    if (sourceNames.length === 0) sourceNames.push("Nota manuale Centrale");
    parts.push({ text: `TESTO / CIRCOLARE INCOLLATA:\n${freeText}` });
  }

  const todayIt = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const prompt = `Sei il motore di Credit Policy Intelligence di Prontopratica (piattaforma italiana per mediatori creditizi e broker mutui).
Analizza i file / testi caricati dal Super-Admin per capire se contengono AGGIORNAMENTI UTILI su policy mutui, tassi (TAN/spread/IRS/Euribor/Green/CONSAP), LTV/LTC, rapporti rata/reddito (R/R), soglie di sussistenza, limiti di età/durata, tipi di contratto o regole istruttorie di una o più banche.

CATALOGO BANCHE ATTUALE:
${JSON.stringify(catalogContext, null, 2)}

REGOLE OBBLIGATORIE:
1. Se il materiale NON contiene alcuna informazione utile di policy creditizia o condizioni mutui bancarie (es. documento cliente, fattura, file vuoto o irrilevante), imposta hasUsefulUpdates = false, updates = [] e spiega chiaramente il motivo in italiano in explanation.
2. Se contiene informazioni utili per una o più banche:
   - Associa lo slug esatto dal CATALOGO BANCHE ATTUALE quando l'istituto corrisponde (es. "ING / ING Bank" -> slug "ing", "Banca Valsabbina" -> "valsabbina", "BPER Banca" -> "bper", "BDM Banca / Mediocredito Centrale" -> "bdm", "Crédit Agricole" -> "credit-agricole", "Mediobanca Premier / CheBanca" -> "che-banca", "Banco BPM" -> "bpm", "Monte dei Paschi" -> "mps", "Cassa di Risparmio di Asti" -> "cr-asti").
   - Se è una banca nuova non presente a catalogo (escludendo Intesa Sanpaolo che non fa parte del catalogo convenzionato), imposta isNewBank = true e crea uno slug pulito minuscolo.
   - NON includere MAI nomi di direttori di filiale, numeri di telefono personali, email personali o note riservate a una singola città: estrai SOLO regole di credito, tassi, prodotti e procedure valide a livello nazionale.
   - In rowsToUpsert usa etichette coerenti con quelle già presenti in rowLabels della banca (es. "DURATA", "LTV / LTC", "RAPPORTO RATA/REDDITO", "SUSSISTENZA", "TASSI / CONDIZIONI", "CONSAP", "CONTRATTO DETERMINATO", "AUTONOMI", "PARTICOLARITA'") aggiornando solo le voci toccate dal documento.
   - In scoringRulesPatch inserisci SOLO i numeri effettivamente indicati o aggiornati dal documento (es. maxRrSingle = 0.35 per 35%, indicativeTan = 0.0295 per TAN 2,95%, maxAgeAtMaturity = 80, subsistence1 = 850, subsistence2 = 1150, formula = "GROSS_RATIO" oppure "NET_AVAILABLE_RATIO"). Lascia null i parametri non menzionati.`;

  const ai = new GoogleGenAI({ apiKey });
  const models = resolveGeminiModels();
  let parsedResponse: {
    hasUsefulUpdates: boolean;
    explanation: string;
    updates: Array<{
      slug: string;
      bankName: string;
      isNewBank: boolean;
      changeSummary: string;
      updatedSummary?: string | null;
      rowsToUpsert: BankPolicyRow[];
      detailNotesToAppend?: string | null;
      scoringRulesPatch?: Record<string, unknown> | null;
    }>;
  } | null = null;
  let lastErr: unknown;

  for (const model of models) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }, ...parts],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: updateResponseSchema,
        },
      });
      if (!res.text) throw new Error("Risposta vuota dal modello");
      parsedResponse = JSON.parse(res.text);
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!parsedResponse) {
    return {
      error: `Analisi del file non riuscita: ${
        lastErr instanceof Error ? lastErr.message : String(lastErr)
      }`,
    };
  }

  if (!parsedResponse.hasUsefulUpdates || parsedResponse.updates.length === 0) {
    return {
      ok: true,
      hasUsefulUpdates: false,
      explanation:
        parsedResponse.explanation ||
        "Nessun aggiornamento di policy bancaria o condizioni mutuo rilevato nel file caricato.",
      updatedBanks: [],
    };
  }

  const catalogBySlug = new Map(currentCatalog.map((b) => [b.slug, b]));
  const allStudios = await db
    .select({ id: studios.id, config: studios.config })
    .from(studios);

  const sourceLabel = sourceNames.join(", ").slice(0, 240);
  const report: BankCatalogUpdateReportItem[] = [];

  for (const upd of parsedResponse.updates) {
    const cleanSlug = catalogBySlug.has(upd.slug)
      ? upd.slug
      : slugifyBankName(upd.slug || upd.bankName);
    if (
      cleanSlug === "intesa" ||
      upd.bankName.trim().toLowerCase().includes("intesa")
    ) {
      continue;
    }
    const existingBase = catalogBySlug.get(cleanSlug);
    const bankName = existingBase?.bankName || upd.bankName.trim().toUpperCase();
    const isNewBank = !existingBase;

    const nextRows = mergeBankRows(
      existingBase?.rows ?? [],
      upd.rowsToUpsert ?? [],
    );

    const cleanSummary = upd.updatedSummary?.trim()
      ? sanitizeBankTextForNationalCatalog(upd.updatedSummary.trim())
      : existingBase?.summary ?? sanitizeBankTextForNationalCatalog(upd.changeSummary);

    const cleanAppend = upd.detailNotesToAppend?.trim()
      ? sanitizeBankTextForNationalCatalog(upd.detailNotesToAppend.trim())
      : "";

    const baseDetail = existingBase?.detailText?.trim() ?? "";
    const nextDetail = cleanAppend
      ? [
          baseDetail,
          `--- AGGIORNAMENTO POLICY (${todayIt}) ---\n${cleanAppend}`,
        ]
          .filter(Boolean)
          .join("\n\n")
      : baseDetail || null;

    const cleanScoringPatch = sanitizeScoringPatch(upd.scoringRulesPatch);
    const mergedScoringRules: Partial<BankScoringRules> | null =
      existingBase?.scoringRules || cleanScoringPatch
        ? {
            ...(existingBase?.scoringRules ?? {}),
            ...(cleanScoringPatch ?? {}),
          }
        : null;

    const sortOrder = existingBase?.sortOrder ?? currentCatalog.length + 10;

    // 1. Salva nel catalogo master globale (per tutti i futuri studi e sync)
    await db
      .insert(globalBankCatalog)
      .values({
        slug: cleanSlug,
        bankName,
        summary: cleanSummary,
        rows: nextRows,
        detailText: nextDetail,
        scoringRules: mergedScoringRules,
        sortOrder,
        lastSourceFile: sourceLabel,
        lastChangeNote: upd.changeSummary,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: globalBankCatalog.slug,
        set: {
          bankName,
          summary: cleanSummary,
          rows: nextRows,
          detailText: nextDetail,
          scoringRules: mergedScoringRules,
          lastSourceFile: sourceLabel,
          lastChangeNote: upd.changeSummary,
          updatedAt: new Date(),
        },
      });

    // 2. Propaga subito l'aggiornamento a tutti gli studi attivi
    let studiosUpdated = 0;
    for (const studio of allStudios) {
      const cfg = (studio.config ?? {}) as StudioCustomConfig;
      const enabledList = (cfg.enabledBanks ?? [])
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const studioAllowsBank =
        enabledList.length === 0 ||
        enabledList.includes(cleanSlug.toLowerCase()) ||
        enabledList.includes(bankName.toLowerCase());

      const [existingStudioRow] = await db
        .select()
        .from(bankPolicies)
        .where(
          and(
            eq(bankPolicies.studioId, studio.id),
            eq(bankPolicies.slug, cleanSlug),
          ),
        )
        .limit(1);

      if (existingStudioRow) {
        // Preserva intatto il testo/note locali di Euroansa Inzago appendendo la nota nuova in coda
        const studioMergedRows = mergeBankRows(
          existingStudioRow.rows ?? [],
          upd.rowsToUpsert ?? [],
        );
        const studioNextDetail = cleanAppend
          ? [
              existingStudioRow.detailText?.trim() ?? "",
              `--- AGGIORNAMENTO POLICY (${todayIt}) ---\n${cleanAppend}`,
            ]
              .filter(Boolean)
              .join("\n\n")
          : existingStudioRow.detailText;

        const studioScoring: Partial<BankScoringRules> | null =
          existingStudioRow.scoringRules || mergedScoringRules
            ? {
                ...(existingStudioRow.scoringRules ?? {}),
                ...(mergedScoringRules ?? {}),
              }
            : null;

        await db
          .update(bankPolicies)
          .set({
            summary:
              studio.id === DEFAULT_EUROANSA_STUDIO_ID
                ? existingStudioRow.summary || cleanSummary
                : cleanSummary,
            rows: studioMergedRows,
            detailText: studioNextDetail,
            scoringRules: studioScoring,
            updatedAt: new Date(),
          })
          .where(eq(bankPolicies.id, existingStudioRow.id));
        studiosUpdated += 1;
      } else if (studioAllowsBank) {
        await db.insert(bankPolicies).values({
          studioId: studio.id,
          bankName,
          slug: cleanSlug,
          summary: cleanSummary,
          rows: nextRows,
          detailText: nextDetail,
          scoringRules: mergedScoringRules,
          sortOrder,
        });
        studiosUpdated += 1;
      }
    }

    report.push({
      slug: cleanSlug,
      bankName,
      isNewBank,
      changeSummary: upd.changeSummary,
      studiosUpdated,
    });
  }

  revalidatePath("/dashboard/centrale");
  revalidatePath("/dashboard/banche");
  revalidatePath("/dashboard");

  return {
    ok: true,
    hasUsefulUpdates: true,
    explanation: parsedResponse.explanation,
    updatedBanks: report,
  };
}

export async function listRecentCatalogUpdates() {
  try {
    await ensureSchema();
    return await db
      .select({
        slug: globalBankCatalog.slug,
        bankName: globalBankCatalog.bankName,
        lastSourceFile: globalBankCatalog.lastSourceFile,
        lastChangeNote: globalBankCatalog.lastChangeNote,
        updatedAt: globalBankCatalog.updatedAt,
      })
      .from(globalBankCatalog)
      .orderBy(desc(globalBankCatalog.updatedAt))
      .limit(8);
  } catch {
    return [];
  }
}
