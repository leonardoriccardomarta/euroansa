import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  FilePenLine,
  FolderCheck,
  Lock,
  LogIn,
  UserPlus,
} from "lucide-react";
import {
  LandingDemoRequestForm,
  LandingRoiCalculator,
  LandingWorkflowSimulator,
} from "@/components/landing/landing-interactive";
import { APP_NAME } from "@/lib/brand";

const SITE_URL = (
  process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://www.prontopratica.app"
).replace(/\/$/, "");

export const metadata: Metadata = {
  title: `${APP_NAME} — Gestionale per mediatori creditizi e broker mutui`,
  description:
    "Gestionale cloud per studi di mediazione creditizia e broker mutui: documenti in ordine, checklist, calcolo rata e LTV, moduli e invio del fascicolo alla segreteria.",
  alternates: {
    canonical: "/",
  },
};

const FAQ_ITEMS = [
  {
    q: "Cos'è Prontopratica e per quali studi è progettato?",
    a: "Prontopratica è un gestionale cloud per studi di mediazione creditizia e broker mutui. Tiene insieme in un unico posto i documenti dei clienti, la checklist di ogni pratica, il calcolo di rata e LTV, la compilazione dei moduli, l'invio del fascicolo alla segreteria e il controllo di pratiche rogitate e provvigioni.",
  },
  {
    q: "Prontopratica compila anche i moduli PDF?",
    a: "Sì. Prontopratica compila automaticamente i moduli PDF (CONSAP, informative IDD, Privacy, Adeguata Verifica e questionari bancari) con i dati già presenti nella pratica. Funziona su PDF con campi nativi e su scansioni; puoi comunque ritoccare ogni campo sull'anteprima prima del salvataggio nella cartella della pratica.",
  },
  {
    q: "Ogni studio può personalizzare sottocartelle, checklist documenti e banche?",
    a: "Sì. All'attivazione configuriamo per ciascuno studio la struttura delle sottocartelle per pratiche singole e cointestate, l'elenco dei documenti richiesti in checklist, le schede policy delle banche partner e il numero di posti broker. L'Admin dello studio gestisce poi in completa autonomia le credenziali dei propri collaboratori, le assegnazioni e le quote provvigionali.",
  },
  {
    q: "Prontopratica legge la posta in arrivo dello studio o richiede obbligatoriamente Gmail?",
    a: "No, Prontopratica non legge né scansiona mai le email in entrata dello studio. Per l'invio dei pacchetti alla segreteria e dei solleciti ai clienti puoi collegare facoltativamente un indirizzo Gmail di studio (con permesso limitato al solo invio gmail.send), oppure generare in un click il link pacchetto crittografato da inviare con Outlook, Aruba, Apple Mail, PEC o WhatsApp.",
  },
  {
    q: "Dove vengono conservati i documenti dei clienti ai fini GDPR?",
    a: "I documenti sono archiviati in modo cifrato nell'Unione Europea. I dati di ogni studio sono separati da quelli degli altri, i link inviati alla segreteria scadono dopo 7 giorni e i dati non vengono usati per addestrare modelli AI.",
  },
] as const;

const COMPARISON_ROWS = [
  {
    task: "Rinomina e smistamento documenti",
    before:
      "Apertura manuale di ogni file WhatsApp o scanner, rinomina e spostamento a mano tra cartelle",
    after:
      "File riconosciuti e rinominati con mese per esteso e standard dello studio (es. ROSSI_BustaPaga_Ottobre_2026.pdf), divisi per richiedente",
  },
  {
    task: "Controllo scadenze e solleciti cliente",
    before:
      "Spunta su foglio separato e scrittura manuale della lista documenti mancanti",
    after:
      "Checklist aggiornata in automatico su documenti scaduti o mancanti e messaggio di sollecito pronto da inviare",
  },
  {
    task: "Compilazione dei moduli",
    before:
      "Ricopiatura manuale degli stessi dati anagrafici e catastali su ogni modulo",
    after:
      "Campi compilati dai documenti in cartella e dalla Relazione Broker, modificabili prima del salvataggio in pratica",
  },
  {
    task: "Invio del fascicolo in segreteria",
    before:
      "Allegati pesanti respinti via mail o cartelle cloud senza scadenza né storico invii",
    after:
      "Link pacchetto valido 7 giorni (anteprima singoli PDF + ZIP ordinato), via Gmail dello studio o con la tua email abituale",
  },
  {
    task: "Collaboratori, CRM e pratiche rogitate",
    before:
      "Fogli provvigioni separati dall'archivio pratiche, nessuna visibilità in tempo reale",
    after:
      "Account dedicati per ogni broker con Lead, Appuntamenti, Sviluppo agenzie, pratiche rogitate e calcolo quote",
  },
] as const;

const STRUCTURED_DATA_GRAPH = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: APP_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/icon.jpg`,
      email: "supporto@prontopratica.app",
      areaServed: {
        "@type": "Country",
        name: "Italia",
      },
      description:
        "Software gestionale cloud per studi di mediazione creditizia e broker del credito in Italia.",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: APP_NAME,
      inLanguage: "it-IT",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#software`,
      name: APP_NAME,
      url: SITE_URL,
      applicationCategory: "BusinessApplication",
      applicationSubCategory:
        "Software Gestionale per Mediazione Creditizia e Istruttoria Mutui",
      operatingSystem: "Web Cloud (Desktop, Tablet, Mobile)",
      inLanguage: "it-IT",
      provider: { "@id": `${SITE_URL}/#organization` },
      audience: {
        "@type": "BusinessAudience",
        audienceType:
          "Studi di mediazione creditizia, società OAM, broker mutui e consulenti del credito",
      },
      featureList: [
        "Classificazione e rinomina automatica di oltre 40 documenti mutuo italiani",
        "Checklist istruttoria separata per pratiche singole e coppie cointestate",
        "Estrazione netto mensile buste paga, reddito CU/730, calcolo rata sostenibile e LTV",
        "Compilazione automatica dei moduli PDF dai dati della pratica",
        "Invio pacchetti documentali crittografati con scadenza a 7 giorni per segreteria e banche",
        "Gestione multi-studio e multi-broker con CRM appuntamenti, pratiche rogitate e calcolo provvigioni",
        "Archiviazione documentale in Unione Europea conforme GDPR",
      ],
    },
    {
      "@type": "FAQPage",
      "@id": `${SITE_URL}/#faqpage`,
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.a,
        },
      })),
    },
  ],
};

export default function LandingPage() {
  return (
    <div className="pp-landing">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(STRUCTURED_DATA_GRAPH),
        }}
      />

      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
          <Link
            id="nav-brand-home"
            href="/"
            className="flex shrink-0 items-center gap-2 whitespace-nowrap text-slate-950 sm:gap-2.5"
          >
            <Image
              src="/icon-192.png"
              alt={`Logo ${APP_NAME}`}
              width={36}
              height={36}
              className="h-8 w-8 shrink-0 rounded-xl shadow-xs sm:h-9 sm:w-9"
              priority
            />
            <span className="pp-heading text-base font-extrabold tracking-tight text-slate-950 sm:text-lg">
              {APP_NAME}
            </span>
          </Link>

          <nav
            aria-label="Navigazione principale"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 lg:flex xl:gap-8"
          >
            <a
              id="nav-link-simulatore"
              href="#simulatore"
              className="whitespace-nowrap transition hover:text-slate-950"
            >
              Come funziona
            </a>
            <a
              id="nav-link-confronto"
              href="#confronto"
              className="whitespace-nowrap transition hover:text-slate-950"
            >
              Confronto
            </a>
            <a
              id="nav-link-risparmio"
              href="#risparmio"
              className="whitespace-nowrap transition hover:text-slate-950"
            >
              Risparmio
            </a>
            <a
              id="nav-link-sicurezza"
              href="#sicurezza"
              className="whitespace-nowrap transition hover:text-slate-950"
            >
              Sicurezza
            </a>
            <a
              id="nav-link-faq"
              href="#faq"
              className="whitespace-nowrap transition hover:text-slate-950"
            >
              FAQ
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <Link
              id="nav-btn-login"
              href="/login"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 sm:h-10 sm:px-3.5 sm:text-sm"
            >
              <LogIn className="hidden h-4 w-4 text-blue-700 sm:inline" />
              <span className="sm:hidden">Accedi</span>
              <span className="hidden sm:inline">Area Studio</span>
            </Link>
            <a
              id="nav-btn-demo"
              href="#contatti"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-800 sm:h-10 sm:px-4 sm:text-sm"
            >
              <span className="sm:hidden">Demo</span>
              <span className="hidden sm:inline">Richiedi Demo</span>
              <ArrowRight className="hidden h-4 w-4 sm:inline" />
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="border-b border-slate-200/80 pt-8 pb-10 sm:pt-16 sm:pb-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-4xl">
              <p className="pp-eyebrow">
                Gestionale per mediatori creditizi e broker mutui
              </p>
              <h1 className="pp-display mt-2.5 text-[1.75rem] leading-[1.15] font-extrabold text-slate-950 sm:mt-3 sm:text-5xl lg:text-[3.35rem]">
                Le pratiche mutuo del tuo studio, in ordine e sempre sotto controllo.
              </h1>
              <p className="mt-3.5 max-w-3xl text-sm leading-relaxed text-slate-600 sm:mt-5 sm:text-lg">
                Raccogli i documenti dei clienti, ritrova tutto rinominato nella
                cartella giusta, verifica subito quali banche reggono la rata e
                invia il fascicolo alla segreteria. Configurato sul modo di
                lavorare del tuo studio.
              </p>

              <div className="mt-6 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <a
                  id="hero-cta-demo"
                  href="#contatti"
                  className="pp-btn-primary w-full sm:w-auto"
                >
                  Prenota una Demo per il tuo Studio
                  <ArrowRight className="h-4 w-4" />
                </a>
                <div className="grid grid-cols-2 gap-2 sm:contents">
                  <a
                    id="hero-cta-simulator"
                    href="#simulatore"
                    className="pp-btn-secondary px-3 text-xs sm:px-5 sm:text-sm"
                  >
                    Come funziona
                  </a>
                  <Link
                    id="hero-cta-invite"
                    href="/signup"
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 px-2.5 text-xs font-semibold text-slate-700 underline-offset-4 hover:text-blue-800 sm:border-0 sm:bg-transparent sm:px-3 sm:text-sm sm:hover:underline"
                  >
                    <UserPlus className="h-3.5 w-3.5 shrink-0 text-blue-700 sm:h-4 sm:w-4" />
                    <span className="sm:hidden">Codice invito</span>
                    <span className="hidden sm:inline">
                      Hai già un codice invito? Attiva qui
                    </span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Striscia 2x2 compatta su mobile, 4 colonne su desktop */}
            <dl className="mt-8 grid grid-cols-2 gap-3.5 border-t border-slate-200 pt-6 sm:mt-12 sm:gap-6 sm:pt-8 lg:grid-cols-4">
              <div>
                <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-xs">
                  Documenti
                </dt>
                <dd className="pp-heading mt-1 text-base font-extrabold text-slate-950 sm:mt-1.5 sm:text-2xl">
                  Sempre in ordine
                </dd>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600 sm:mt-1 sm:text-xs sm:leading-relaxed">
                  Riconosciuti, rinominati e smistati per richiedente.
                </p>
              </div>

              <div className="border-l border-slate-200 pl-3.5 sm:pl-6">
                <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-xs">
                  Pre-scoring
                </dt>
                <dd className="pp-heading mt-1 text-base font-extrabold text-slate-950 sm:mt-1.5 sm:text-2xl">
                  Per ogni banca
                </dd>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600 sm:mt-1 sm:text-xs sm:leading-relaxed">
                  Rata, R/R, sussistenza ed età sulle policy degli istituti.
                </p>
              </div>

              <div className="lg:border-l lg:border-slate-200 lg:pl-6">
                <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-xs">
                  Moduli PDF
                </dt>
                <dd className="pp-heading mt-1 text-base font-extrabold text-slate-950 sm:mt-1.5 sm:text-2xl">
                  Zero ricopiature
                </dd>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600 sm:mt-1 sm:text-xs sm:leading-relaxed">
                  Dati pratica e Relazione riportati subito nei moduli.
                </p>
              </div>

              <div className="border-l border-slate-200 pl-3.5 sm:pl-6">
                <dt className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:text-xs">
                  Privacy UE
                </dt>
                <dd className="pp-heading mt-1 text-base font-extrabold text-slate-950 sm:mt-1.5 sm:text-2xl">
                  Dati in Europa
                </dd>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600 sm:mt-1 sm:text-xs sm:leading-relaxed">
                  Archivio UE, link 7 giorni e nessuna lettura della tua posta.
                </p>
              </div>
            </dl>
          </div>
        </section>

        {/* Simulatore Interattivo 4 Fasi */}
        <section id="simulatore" className="scroll-mt-16 py-10 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-5 max-w-3xl sm:mb-8">
              <p className="pp-eyebrow">Come funziona</p>
              <h2 className="pp-heading mt-1.5 text-xl font-extrabold text-slate-950 sm:mt-2 sm:text-4xl">
                Dal primo documento al rogito, in un unico posto.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:mt-3 sm:text-base">
                Tocca una delle 4 fasi per provare il flusso reale: file, banche, moduli e invio.
              </p>
            </div>

            <LandingWorkflowSimulator />
          </div>
        </section>

        {/* Tabella Confronto Strutturata */}
        <section
          id="confronto"
          className="scroll-mt-16 border-y border-slate-200/80 bg-white py-10 sm:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <p className="pp-eyebrow">Prima e dopo</p>
              <h2 className="pp-heading mt-1.5 text-xl font-extrabold text-slate-950 sm:mt-2 sm:text-4xl">
                Cosa cambia rispetto a cartelle condivise e fogli Excel.
              </h2>
            </div>

            {/* Mobile: fisarmonica compatta (1ª voce aperta, zero muro di testo, 100% indicizzata SEO) */}
            <div className="mt-5 space-y-2 md:hidden">
              {COMPARISON_ROWS.map((row, idx) => (
                <details
                  key={row.task}
                  open={idx === 0}
                  className="group rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-slate-950">
                    <span>{row.task}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-2.5 space-y-1.5 text-xs leading-relaxed">
                    <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-slate-600">
                      <span className="block font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Prima
                      </span>
                      {row.before}
                    </div>
                    <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 font-medium text-slate-900">
                      <span className="block font-mono text-[10px] font-semibold uppercase tracking-wide text-blue-700">
                        Con {APP_NAME}
                      </span>
                      {row.after}
                    </div>
                  </div>
                </details>
              ))}
            </div>

            {/* Desktop: tabella completa */}
            <div className="mt-8 hidden overflow-x-auto rounded-xl border border-slate-200 md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-4 font-semibold text-slate-700">
                      Attività quotidiana in studio
                    </th>
                    <th className="px-5 py-4 font-semibold text-slate-500">
                      Come si lavora di solito
                    </th>
                    <th className="px-5 py-4 font-bold text-blue-800">
                      Con {APP_NAME}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {COMPARISON_ROWS.map((row) => (
                    <tr key={row.task}>
                      <td className="px-5 py-4 font-semibold text-slate-900">
                        {row.task}
                      </td>
                      <td className="px-5 py-4 text-slate-600">{row.before}</td>
                      <td className="px-5 py-4 font-medium text-slate-900">
                        {row.after}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Calcolatore ROI Ore Studio */}
        <section id="risparmio" className="scroll-mt-16 py-10 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <LandingRoiCalculator />
          </div>
        </section>

        {/* Il tuo studio, Personalizzazione & Sicurezza GDPR */}
        <section
          id="sicurezza"
          className="scroll-mt-16 border-y border-slate-200/80 bg-white py-10 sm:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <p className="pp-eyebrow">Il tuo studio, i tuoi dati</p>
              <h2 className="pp-heading mt-1.5 text-xl font-extrabold text-slate-950 sm:mt-2 sm:text-4xl">
                Si adatta al tuo modo di lavorare. I dati restano separati per studio.
              </h2>
            </div>

            <div className="mt-6 grid gap-3.5 sm:mt-10 sm:gap-6 md:grid-cols-3">
              <article className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-6">
                <div className="flex items-center gap-3 md:block">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 sm:h-10 sm:w-10">
                    <Building2 className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <h3 className="pp-heading text-base font-bold text-slate-950 sm:text-lg md:mt-4">
                    Studio e collaboratori
                  </h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  Ricevi l&apos;account <strong>Admin</strong> già pronto e crei tu gli accessi dei tuoi broker. Ogni collaboratore vede le proprie pratiche; la direzione vede tutto il portafoglio.
                </p>
              </article>

              <article className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-6">
                <div className="flex items-center gap-3 md:block">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 sm:h-10 sm:w-10">
                    <FolderCheck className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <h3 className="pp-heading text-base font-bold text-slate-950 sm:text-lg md:mt-4">
                    Cartelle, checklist e policy banche
                  </h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  Sottocartelle personalizzate, checklist per dipendenti, autonomi e pensionati e pre-scoring calibrato sulle policy delle banche con cui lavori.
                </p>
              </article>

              <article className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:p-6">
                <div className="flex items-center gap-3 md:block">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 sm:h-10 sm:w-10">
                    <Lock className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <h3 className="pp-heading text-base font-bold text-slate-950 sm:text-lg md:mt-4">
                    Privacy e dati in UE
                  </h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                  Documenti archiviati nell&apos;<strong>Unione Europea</strong>, mai usati per addestrare modelli esterni. Prontopratica non legge la tua posta: Gmail, se collegata, serve solo per inviare.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Domande Frequenti (FAQ SEO + GEO) */}
        <section id="faq" className="scroll-mt-16 py-10 sm:py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="pp-eyebrow">Domande Frequenti</p>
              <h2 className="pp-heading mt-1.5 text-xl font-extrabold text-slate-950 sm:mt-2 sm:text-4xl">
                Domande frequenti
              </h2>
            </div>

            <div className="mt-6 space-y-2.5 sm:mt-10 sm:space-y-3">
              {FAQ_ITEMS.map((item, idx) => (
                <details
                  key={item.q}
                  id={`faq-item-${idx + 1}`}
                  open={idx === 0}
                  className="pp-faq-item group rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-2xs sm:px-5 sm:py-4"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-left text-sm font-bold text-slate-950 sm:gap-4 sm:text-base">
                    <span>{item.q}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-600 sm:mt-3 sm:pt-3 sm:text-sm">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Richiesta Demo & Onboarding Studio */}
        <section
          id="contatti"
          className="scroll-mt-16 border-t border-slate-200/80 bg-slate-100/70 py-10 sm:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid gap-6 sm:gap-10 lg:grid-cols-12 lg:items-start">
              <div className="space-y-4 lg:col-span-5">
                <p className="pp-eyebrow">Richiedi una demo</p>
                <h2 className="pp-heading text-xl font-extrabold text-slate-950 sm:text-4xl">
                  Porta il tuo studio su {APP_NAME}.
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 sm:text-base">
                  Ti mostriamo Prontopratica con una pratica di esempio e prepariamo il tuo studio con cartelle, banche e collaboratori.
                </p>

                <ul className="grid gap-2 pt-0.5 text-xs text-slate-700 sm:space-y-1 sm:text-sm">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Setup iniziale:</strong> cartelle, checklist e banche configurate con te.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Zero installazioni:</strong> subito attivo da computer, tablet e smartphone.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Guida integrata:</strong> una pratica di prova pronta al primo accesso.
                    </span>
                  </li>
                </ul>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600 sm:p-4">
                  <p className="font-semibold text-slate-900">
                    Sei già cliente o hai un codice di attivazione?
                  </p>
                  <div className="mt-2 flex flex-wrap gap-3 font-semibold">
                    <Link
                      id="contact-link-login"
                      href="/login"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Accedi allo Studio
                    </Link>
                    <span>·</span>
                    <Link
                      id="contact-link-signup"
                      href="/signup"
                      className="inline-flex items-center gap-1 text-slate-800 hover:underline"
                    >
                      <FilePenLine className="h-3.5 w-3.5" />
                      Attiva Codice Invito
                    </Link>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7">
                <LandingDemoRequestForm />
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer Semantico & Legale */}
      <footer className="border-t border-slate-200 bg-white pt-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="space-y-1.5">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-bold text-slate-900"
            >
              <Image
                src="/icon-192.png"
                alt={`Logo ${APP_NAME}`}
                width={24}
                height={24}
                className="h-6 w-6 shrink-0 rounded-md shadow-2xs"
              />
              <span>{APP_NAME}</span>
            </Link>
            <p>
              Gestionale cloud per studi di mediazione creditizia e broker mutui.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-medium text-slate-600">
            <Link
              id="footer-link-login"
              href="/login"
              className="hover:text-slate-950 hover:underline"
            >
              Accesso Operatori
            </Link>
            <Link
              id="footer-link-signup"
              href="/signup"
              className="hover:text-slate-950 hover:underline"
            >
              Attiva Invito Studio
            </Link>
            <Link
              id="footer-link-privacy"
              href="/privacy"
              className="hover:text-slate-950 hover:underline"
            >
              Informativa sulla Privacy
            </Link>
            <Link
              id="footer-link-terms"
              href="/terms"
              className="hover:text-slate-950 hover:underline"
            >
              Termini di Servizio
            </Link>
            <a
              id="footer-link-llms"
              href="/llms.txt"
              className="hover:text-slate-950 hover:underline"
            >
              llms.txt
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
