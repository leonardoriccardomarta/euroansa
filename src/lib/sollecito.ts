import {
  sheetRowsForRequired,
  type SheetSection,
} from "@/lib/config/documents";
import type { DocumentType } from "@/db/schema";
import type {
  ChecklistResult,
  CoupleChecklistEvaluation,
} from "@/lib/checklist";

function formatBrokerSignature(
  brokerName?: string,
  studioName?: string,
): string {
  const b = (brokerName || "").trim();
  const s = (studioName || "").trim() || "Studio Mediazione";
  if (!b) return s;
  if (b.toLowerCase().includes(s.toLowerCase())) return b;
  return `${b} - ${s}`;
}

function collectMissingLabels(
  checklist: ChecklistResult,
  studioCatalog?: {
    sections?: SheetSection[];
    labels?: Partial<Record<DocumentType, string>>;
  },
): string[] {
  const rows = sheetRowsForRequired(checklist.required, studioCatalog);
  return rows
    .filter((row) => {
      const allOk = row.types.every((t) =>
        checklist.presentValid.includes(t),
      );
      return !allOk;
    })
    .map((row) => {
      const invalid = row.types.some((t) => checklist.invalid.includes(t));
      return invalid ? `${row.label} (da verificare)` : row.label;
    });
}

export function buildSollecitoMessage(params: {
  clientName: string;
  brokerName: string;
  studioName?: string;
  checklist: ChecklistResult;
  coupleChecklist?: CoupleChecklistEvaluation | null;
  studioCatalog?: {
    sections?: SheetSection[];
    labels?: Partial<Record<DocumentType, string>>;
  };
}): string {
  const clientFirstName =
    params.clientName.trim().split(/\s+/)[0] || params.clientName;
  const signature = formatBrokerSignature(params.brokerName, params.studioName);

  if (params.checklist.isUnset) {
    return `Ciao ${clientFirstName},

per procedere con la pratica mutuo ti ricordo di inviarmi i documenti che ti ho indicato.

Puoi inviarmeli pure via WhatsApp o email.
Grazie!
${signature}`;
  }

  if (params.coupleChecklist) {
    const app1Missing = collectMissingLabels(
      params.coupleChecklist.applicant1,
      params.studioCatalog,
    );
    const app2Missing = collectMissingLabels(
      params.coupleChecklist.applicant2,
      params.studioCatalog,
    );
    const immMissing = collectMissingLabels(
      params.coupleChecklist.immobile,
      params.studioCatalog,
    );

    const blocks: string[] = [];
    if (app1Missing.length > 0) {
      blocks.push(
        `${params.coupleChecklist.applicant1.name}:\n${app1Missing.map((l) => `• ${l}`).join("\n")}`,
      );
    }
    if (app2Missing.length > 0) {
      blocks.push(
        `${params.coupleChecklist.applicant2.name}:\n${app2Missing.map((l) => `• ${l}`).join("\n")}`,
      );
    }
    if (immMissing.length > 0) {
      blocks.push(
        `Immobile / Pratica:\n${immMissing.map((l) => `• ${l}`).join("\n")}`,
      );
    }

    if (blocks.length > 0) {
      const greeting = params.coupleChecklist.applicant2.name
        ? `${clientFirstName} e ${params.coupleChecklist.applicant2.name.trim().split(/\s+/)[0]}`
        : clientFirstName;
      return `Ciao ${greeting},

per procedere con la pratica mutuo vi ricordo di inviarmi i documenti mancanti:

${blocks.join("\n\n")}

Potete inviarmeli pure via WhatsApp o email.
Grazie!
${signature}`;
    }
  }

  const missingLabels = collectMissingLabels(
    params.checklist,
    params.studioCatalog,
  );

  if (missingLabels.length === 0) {
    return `Ciao ${clientFirstName},

per procedere con la pratica mutuo ti ricordo di inviarmi i documenti che ti ho indicato.

Puoi inviarmeli pure via WhatsApp o email.
Grazie!
${signature}`;
  }

  const list = missingLabels.map((l) => `• ${l}`).join("\n");

  return `Ciao ${clientFirstName},

per procedere con la pratica mutuo ti ricordo di inviarmi i documenti che ti ho indicato:

${list}

Puoi inviarmeli pure via WhatsApp o email.
Grazie!
${signature}`;
}
