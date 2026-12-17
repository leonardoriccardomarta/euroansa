import { sheetRowsForRequired } from "@/lib/config/documents";
import type { ChecklistResult } from "@/lib/checklist";

function formatBrokerSignature(
  brokerName?: string,
  studioName?: string,
): string {
  const b = (brokerName || "").trim();
  const s = (studioName || "").trim() || "Euroansa Inzago";
  if (!b) return s;
  if (b.toLowerCase().includes(s.toLowerCase()) || /euroansa/i.test(b)) return b;
  return `${b} - ${s}`;
}

export function buildSollecitoMessage(params: {
  clientName: string;
  brokerName: string;
  studioName?: string;
  checklist: ChecklistResult;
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

  const rows = sheetRowsForRequired(params.checklist.required);
  const missingLabels = rows
    .filter((row) => {
      const allOk = row.types.every((t) =>
        params.checklist.presentValid.includes(t),
      );
      return !allOk;
    })
    .map((row) => {
      const invalid = row.types.some((t) =>
        params.checklist.invalid.includes(t),
      );
      return invalid ? `${row.label} (da rifare)` : row.label;
    });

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
