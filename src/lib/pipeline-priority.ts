import type { ApplicationStatus } from "@/db/schema";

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

export function statusBadgeClass(status: string) {
  if (
    status === "DELIBERATA" ||
    status === "DELIBERA_REDDITUALE" ||
    status === "ROGITATA"
  )
    return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (status === "DOCUMENTI_INCOMPLETI")
    return "bg-red-100 text-red-800 border-red-200";
  if (status === "COMPLETA_DA_INOLTRARE")
    return "bg-primary-50 text-primary-700 border-primary-200";
  if (
    status === "INVIATA_IN_BANCA" ||
    status === "INVIATA_A_SEGRETERIA" ||
    status === "PERIZIA_INCARICATA" ||
    status === "PERIZIA_PRESA" ||
    status === "PREPARAZIONE_ATTO" ||
    status === "PERIZIA_EFFETTUATA" ||
    status === "DELIBERA_FINALE"
  )
    return "bg-amber-100 text-amber-800 border-amber-200";
  if (status === "IN_ATTESA_RISCONTRO_CLIENTE")
    return "bg-slate-100 text-slate-500 border-slate-300 dark:bg-slate-800 dark:text-slate-400 opacity-80";
  return "bg-slate-100 text-slate-700 border-slate-200";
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
