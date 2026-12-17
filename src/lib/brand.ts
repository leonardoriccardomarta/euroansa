/** Nome prodotto UI (non usare marchi terzi). Override: NEXT_PUBLIC_APP_NAME */
export const APP_NAME =
  process.env.NEXT_PUBLIC_APP_NAME?.trim() || "Prontopratica";

export const APP_TAGLINE = "Gestione pratiche mutuo multi-studio";

/** Etichetta oggetto email notifiche interne / segreteria (senza dipendere da lettura mail). */
export function gmailSubjectTag(studioName?: string | null): string {
  const clean = studioName?.trim();
  return `[${clean || APP_NAME}]`;
}
