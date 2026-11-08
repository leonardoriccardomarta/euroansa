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
  { label: string; badge: string; bg?: string; text?: string; border?: string }
> = {
  IN_ATTESA_DOCUMENTI: {
    label: "In attesa documenti",
    badge: "bg-slate-100 text-slate-700 border border-slate-300 font-medium",
  },
  DOCUMENTI_INCOMPLETI: {
    label: "Documenti incompleti",
    badge: "bg-amber-100 text-amber-900 border border-amber-300 font-medium",
  },
  COMPLETA_DA_INOLTRARE: {
    label: "Completa da inoltrare",
    badge: "bg-sky-100 text-sky-800 border border-sky-300 font-medium",
  },
  IN_ATTESA_RISCONTRO_CLIENTE: {
    label: "In attesa di riscontro cliente",
    badge: "bg-orange-100 text-orange-800 border border-orange-300 font-medium",
  },
  IN_ATTESA_RISCONTRO: {
    label: "In attesa di riscontro cliente",
    badge: "bg-orange-100 text-orange-800 border border-orange-300 font-medium",
  },
  INVIATA_IN_BANCA: {
    label: "Inviata in banca",
    badge: "bg-indigo-100 text-indigo-800 border border-indigo-300 font-medium",
  },
  INVIATA_A_SEGRETERIA: {
    label: "Inviata in banca",
    badge: "bg-indigo-100 text-indigo-800 border border-indigo-300 font-medium",
  },
  PERIZIA_INCARICATA: {
    label: "Perizia incaricata",
    badge: "bg-violet-100 text-violet-800 border border-violet-300 font-medium",
  },
  PERIZIA_PRESA: {
    label: "Perizia incaricata",
    badge: "bg-violet-100 text-violet-800 border border-violet-300 font-medium",
  },
  PERITO_NOMINATO: {
    label: "Perizia incaricata",
    badge: "bg-violet-100 text-violet-800 border border-violet-300 font-medium",
  },
  PERIZIA_EFFETTUATA: {
    label: "Perizia effettuata",
    badge: "bg-purple-100 text-purple-800 border border-purple-300 font-medium",
  },
  DELIBERATA: {
    label: "Deliberata",
    badge: "bg-teal-100 text-teal-800 border border-teal-300 font-medium",
  },
  DELIBERA_REDDITUALE: {
    label: "Deliberata",
    badge: "bg-teal-100 text-teal-800 border border-teal-300 font-medium",
  },
  DELIBERA_FINALE: {
    label: "Delibera finale",
    badge: "bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold",
  },
  PREPARAZIONE_ATTO: {
    label: "Preparazione atto",
    badge: "bg-cyan-100 text-cyan-800 border border-cyan-300 font-medium",
  },
  ROGITATA: {
    label: "Rogitata",
    badge: "bg-blue-100 text-blue-900 border border-blue-400 font-bold",
  },
  ANNULLATA: {
    label: "Annullata / Respinta",
    badge: "bg-rose-100 text-rose-800 border border-rose-300 font-medium",
  },
  ANOMALIA: {
    label: "Anomalia / Bloccata",
    badge: "bg-rose-100 text-rose-800 border border-rose-300 font-medium",
  },
};

const DEFAULT_STATUS_CONFIG = {
  label: "Non definito",
  badge: "bg-slate-100 text-slate-700 border border-slate-300 font-medium",
};

export function getStatusConfig(status: string) {
  const normalized = normalizeStatus(status);
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG[normalized] ?? DEFAULT_STATUS_CONFIG;
  return {
    ...cfg,
    className: cfg.badge,
    bg: cfg.badge.split(" ")[0] || "bg-slate-100",
    text: cfg.badge.split(" ")[1] || "text-slate-700",
    border: cfg.badge.split(" ")[2] || "border-slate-300",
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
