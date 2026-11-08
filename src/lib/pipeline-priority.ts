import type { ApplicationStatus } from "@/db/schema";

/**
 * Normalizza lo stato preservando esplicitamente la distinzione tra DELIBERATA e DELIBERA_FINALE.
 * Converte solo vecchi alias legacy deprati.
 */
export function normalizeStatus(
  status: ApplicationStatus | string | null | undefined,
): ApplicationStatus {
  if (!status) return "DOCUMENTI_INCOMPLETI";
  const s = String(status).trim();

  // Stati canonici attivi (nessuna alterazione)
  if (s === "DELIBERATA") return "DELIBERATA";
  if (s === "DELIBERA_FINALE") return "DELIBERA_FINALE";
  if (s === "INVIATA_IN_BANCA") return "INVIATA_IN_BANCA";
  if (s === "DOCUMENTI_INCOMPLETI") return "DOCUMENTI_INCOMPLETI";
  if (s === "COMPLETA_DA_INOLTRARE") return "COMPLETA_DA_INOLTRARE";
  if (s === "PERIZIA_INCARICATA") return "PERIZIA_INCARICATA";
  if (s === "PERIZIA_EFFETTUATA") return "PERIZIA_EFFETTUATA";
  if (s === "PREPARAZIONE_ATTO") return "PREPARAZIONE_ATTO";
  if (s === "ROGITATA") return "ROGITATA";
  if (s === "IN_ATTESA_RISCONTRO_CLIENTE") return "IN_ATTESA_RISCONTRO_CLIENTE";
  if (s === "ANNULLATA") return "ANNULLATA";
  if (s === "ANOMALIA") return "ANOMALIA";
  if (s === "IN_ATTESA_DOCUMENTI") return "DOCUMENTI_INCOMPLETI";

  // Alias legacy storici del DB
  if (s === "INVIATA_A_SEGRETERIA") return "INVIATA_IN_BANCA";
  if (s === "DELIBERA_REDDITUALE") return "DELIBERATA";
  if (s === "PERIZIA_PRESA" || s === "PERITO_NOMINATO") return "PERIZIA_INCARICATA";
  if (s === "IN_ATTESA_RISCONTRO") return "IN_ATTESA_RISCONTRO_CLIENTE";

  return s as ApplicationStatus;
}

export const PIPELINE_PRIORITY: Record<string, number> = {
  IN_ATTESA_RISCONTRO_CLIENTE: 1,
  DOCUMENTI_INCOMPLETI: 2,
  COMPLETA_DA_INOLTRARE: 3,
  INVIATA_IN_BANCA: 4,
  INVIATA_A_SEGRETERIA: 4,
  DELIBERATA: 5,
  DELIBERA_REDDITUALE: 5,
  PERIZIA_INCARICATA: 6,
  PERIZIA_PRESA: 6,
  PERIZIA_EFFETTUATA: 7,
  DELIBERA_FINALE: 8,
  PREPARAZIONE_ATTO: 9,
  ROGITATA: 10,
};

export const STATUS_CONFIG: Record<
  string,
  { label: string; bg: string; text: string; border: string }
> = {
  DOCUMENTI_INCOMPLETI: {
    label: "Documenti Incompleti",
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-200",
  },
  IN_ATTESA_DOCUMENTI: {
    label: "In attesa documenti",
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-200",
  },
  COMPLETA_DA_INOLTRARE: {
    label: "Completa da Inoltrare",
    bg: "bg-sky-50",
    text: "text-sky-700",
    border: "border-sky-200",
  },
  IN_ATTESA_RISCONTRO: {
    label: "In attesa di riscontro cliente",
    bg: "bg-orange-50",
    text: "text-orange-700",
    border: "border-orange-200",
  },
  IN_ATTESA_RISCONTRO_CLIENTE: {
    label: "In attesa di riscontro cliente",
    bg: "bg-orange-50",
    text: "text-orange-700",
    border: "border-orange-200",
  },
  INVIATA_IN_BANCA: {
    label: "Inviata in Banca",
    bg: "bg-indigo-50",
    text: "text-indigo-700",
    border: "border-indigo-200",
  },
  INVIATA_A_SEGRETERIA: {
    label: "Inviata in Banca",
    bg: "bg-indigo-50",
    text: "text-indigo-700",
    border: "border-indigo-200",
  },
  PERIZIA_INCARICATA: {
    label: "Perizia Incaricata",
    bg: "bg-purple-50",
    text: "text-purple-700",
    border: "border-purple-200",
  },
  PERIZIA_PRESA: {
    label: "Perizia Incaricata",
    bg: "bg-purple-50",
    text: "text-purple-700",
    border: "border-purple-200",
  },
  PERITO_NOMINATO: {
    label: "Perizia Incaricata",
    bg: "bg-purple-50",
    text: "text-purple-700",
    border: "border-purple-200",
  },
  PERIZIA_EFFETTUATA: {
    label: "Perizia Effettuata",
    bg: "bg-purple-50",
    text: "text-purple-700",
    border: "border-purple-200",
  },
  DELIBERATA: {
    label: "Deliberata",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  DELIBERA_REDDITUALE: {
    label: "Deliberata",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  DELIBERA_FINALE: {
    label: "Delibera Finale",
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-300",
  },
  PREPARAZIONE_ATTO: {
    label: "Preparazione Atto",
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200",
  },
  ANNULLATA: {
    label: "Annullata / Respinta",
    bg: "bg-rose-50",
    text: "text-rose-700",
    border: "border-rose-200",
  },
  ANOMALIA: {
    label: "Anomalia / Bloccata",
    bg: "bg-rose-50",
    text: "text-rose-700",
    border: "border-rose-200",
  },
  ROGITATA: {
    label: "Rogitata",
    bg: "bg-teal-50",
    text: "text-teal-800",
    border: "border-teal-300",
  },
};

const DEFAULT_STATUS_CONFIG = {
  label: "Non definito",
  bg: "bg-slate-50",
  text: "text-slate-700",
  border: "border-slate-200",
};

export function getStatusConfig(status: string) {
  const cfg = STATUS_CONFIG[status] ?? DEFAULT_STATUS_CONFIG;
  return {
    ...cfg,
    className: `${cfg.bg} ${cfg.text} ${cfg.border}`,
  };
}

export function statusBadgeClass(status: string): string {
  return getStatusConfig(status).className;
}

export function sortApplications<
  T extends {
    status: ApplicationStatus | string;
    updatedAt: string | Date;
    rogitoAt?: string | Date | null;
  },
>(items: T[], currentStatusFilter?: string): T[] {
  if (currentStatusFilter === "ROGITATA") {
    return items
      .filter((a) => a.status === "ROGITATA")
      .slice()
      .sort((a, b) => {
        const timeA = a.rogitoAt
          ? new Date(a.rogitoAt).getTime()
          : new Date(a.updatedAt).getTime();
        const timeB = b.rogitoAt
          ? new Date(b.rogitoAt).getTime()
          : new Date(b.updatedAt).getTime();
        return timeB - timeA;
      });
  }

  if (currentStatusFilter) {
    return items
      .filter((a) => {
        if (currentStatusFilter === "INVIATA_IN_BANCA") {
          return (
            a.status === "INVIATA_IN_BANCA" ||
            a.status === "INVIATA_A_SEGRETERIA"
          );
        }
        if (currentStatusFilter === "DELIBERATA") {
          return (
            a.status === "DELIBERATA" || a.status === "DELIBERA_REDDITUALE"
          );
        }
        if (currentStatusFilter === "PERIZIA_INCARICATA") {
          return (
            a.status === "PERIZIA_INCARICATA" || a.status === "PERIZIA_PRESA"
          );
        }
        if (currentStatusFilter === "PERIZIA_EFFETTUATA") {
          return a.status === "PERIZIA_EFFETTUATA";
        }
        if (currentStatusFilter === "PREPARAZIONE_ATTO") {
          return a.status === "PREPARAZIONE_ATTO";
        }
        return a.status === currentStatusFilter;
      })
      .slice()
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
  }

  // Tab "Tutti": esclude categoricamente le pratiche ROGITATA
  // Ordine di pipeline: 1. Doc incompleti, 2. Completa da inoltrare, 3. Inviata banca,
  // 4. Deliberata, 5. Perizia incaricata, 6. Preparazione atto, 7. Delibera finale
  // In attesa di riscontro cliente va automaticamente in fondo.
  // Ordinamento secondario: updatedAt decrescente
  return items
    .filter((a) => a.status !== "ROGITATA")
    .slice()
    .sort((a, b) => {
      const prioA = PIPELINE_PRIORITY[a.status] ?? 99;
      const prioB = PIPELINE_PRIORITY[b.status] ?? 99;
      if (prioA !== prioB) {
        return prioA - prioB;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
}
