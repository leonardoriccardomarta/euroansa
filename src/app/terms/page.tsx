import Image from "next/image";
import Link from "next/link";
import { APP_NAME } from "@/lib/brand";

export const metadata = {
  title: "Termini di servizio",
  description: `Termini di servizio di ${APP_NAME}`,
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-slate-50 px-3.5 py-6 pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:px-4 sm:py-12">
      <article className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-8 md:p-10">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600 hover:text-slate-900 sm:text-xs"
        >
          <Image
            src="/icon-192.png"
            alt={APP_NAME}
            width={24}
            height={24}
            className="h-5 w-5 rounded-md shadow-2xs sm:h-6 sm:w-6"
          />
          <span>{APP_NAME}</span>
        </Link>
        <h1 className="mt-2.5 text-xl font-extrabold tracking-tight text-slate-950 sm:mt-3 sm:text-3xl">
          Termini di servizio
        </h1>
        <p className="mt-1 text-[11px] text-slate-500 sm:text-sm">
          Ultimo aggiornamento: 27 dicembre 2026
        </p>
        <p className="mt-1 text-xs font-medium text-slate-700 sm:mt-2 sm:text-sm">
          Gestione pratiche mutuo
        </p>

        <div className="mt-5 space-y-4 text-xs leading-relaxed text-slate-700 sm:mt-8 sm:space-y-6 sm:text-sm">
          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              1. Accettazione e Accesso
            </h2>
            <p>
              L&apos;accesso e l&apos;uso di Prontopratica sono riservati esclusivamente agli studi di mediazione creditizia, ai singoli professionisti e agli operatori da essi espressamente autorizzati e implicano la totale accettazione dei presenti termini.
            </p>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              2. Servizio e Funzionalità Automatiche
            </h2>
            <p>
              Prontopratica fornisce strumenti software per organizzare le pratiche mutuo, archiviare file in modo crittografato, riordinare la documentazione, compilare moduli PDF ed estrarre dati reddituali e anagrafici a supporto dell&apos;operatore.
            </p>
            <p>
              L&apos;applicazione costituisce uno strumento tecnico di ausilio e non sostituisce in alcun modo l&apos;obbligo di verifica professionale del mediatore creditizio. L&apos;operatore umano è tenuto a controllare l&apos;esattezza di tutti i dati estratti prima di inviarli agli istituti bancari o alla segreteria.
            </p>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              3. Account e Misure di Sicurezza
            </h2>
            <ul className="list-disc space-y-1 pl-4 sm:pl-5">
              <li>
                Gli operatori accedono tramite credenziali personali assegnate dal proprio Studio o dalla Centrale Operativa e sono tenuti a mantenere riservate le proprie sessioni.
              </li>
              <li>
                L&apos;accesso al sistema è riservato esclusivamente agli account nominativi preventivamente abilitati dallo Studio: qualsiasi tentativo di accesso con credenziali non autorizzate sarà respinto.
              </li>
              <li>
                I link generati per la trasmissione dei documenti alla segreteria hanno una validità limitata a 7 giorni.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              4. Limitazione di Responsabilità
            </h2>
            <p>
              Il software è fornito a supporto delle attività operative interne. Nei limiti consentiti dalla legge, il fornitore tecnico non risponde di eventuali imprecisioni nelle analisi automatiche dei documenti, di ritardi nell&apos;istruttoria o di mancate concessioni di credito da parte degli istituti finanziari. L&apos;operatore si assume la piena responsabilità della verifica finale dei dati e della conformità della documentazione inoltrata.
            </p>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              5. Sospensione e Modifiche
            </h2>
            <p>
              L&apos;accesso può essere revocato in caso di violazione dei presenti termini o su istruzione dei Committenti / Titolari del trattamento autorizzati. I termini possono essere aggiornati; la data in alto attesta l&apos;ultima revisione.
            </p>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              6. Contatti
            </h2>
            <p>
              Per supporto o segnalazioni tecniche:{" "}
              <a
                className="font-medium text-primary-700 underline"
                href="mailto:supporto@prontopratica.app"
              >
                supporto@prontopratica.app
              </a>
              .
            </p>
          </section>
        </div>

        <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500 sm:mt-10 sm:pt-6 sm:text-sm">
          <Link href="/" className="font-medium text-primary-700 underline">
            Torna alla home
          </Link>
          {" · "}
          <Link href="/privacy" className="font-medium text-primary-700 underline">
            Informativa sulla privacy
          </Link>
          {" · "}
          <Link href="/dashboard" className="font-medium text-primary-700 underline">
            Area Studio
          </Link>
        </p>
      </article>
    </div>
  );
}
