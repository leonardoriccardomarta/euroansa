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
  ShieldCheck,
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
  title: `${APP_NAME} — Software Gestionale Istruttoria Mutui & Compilatore PDF per Mediatori Creditizi`,
  description:
    "Piattaforma cloud italiana per studi di mediazione creditizia e broker mutui: riordino automatico documenti, checklist e calcolo rata/LTV, compilazione moduli PDF a quadretti e scansioni con firma scontornata, invio fascicoli criptati in segreteria.",
  alternates: {
    canonical: "/",
  },
};

const FAQ_ITEMS = [
  {
    q: "Cos'è Prontopratica e per quali studi è progettato?",
    a: "Prontopratica è una piattaforma cloud B2B progettata in Italia specificamente per studi di mediazione creditizia, società iscritte OAM e team di broker mutui (da 1 a oltre 25 collaboratori). Unisce in un unico flusso l'archiviazione ordinata dei documenti cliente, la verifica della checklist istruttoria, il calcolo reddituale e LTV, la compilazione automatica di moduli PDF e il controllo di pratiche rogitate e provvigioni.",
  },
  {
    q: "Il compilatore PDF funziona anche su scansioni e moduli con i quadretti per Codice Fiscale e Date?",
    a: "Sì. Oltre ai moduli PDF con campi AcroForm nativi, Prontopratica analizza geometricamente PDF piatti e scansioni (domande Fondo Prima Casa CONSAP, informative IDD, moduli Privacy, Adeguata Verifica Antiriciclaggio e questionari bancari). Inserisce una lettera o cifra per ogni casella delle griglie a quadretti, separa correttamente Giorno/Mese/Anno, spunta le crocette e permette di spostare o ricalibrare qualsiasi campo direttamente sull'anteprima.",
  },
  {
    q: "Come funziona l'inserimento della firma del cliente sui moduli PDF?",
    a: "È sufficiente caricare una foto scattata con lo smartphone alla firma del cliente (o del cointestatario/garante) su un foglio bianco: Prontopratica rimuove automaticamente lo sfondo della carta, trasforma il tratto in inchiostro nitido trasparente e posiziona la firma sulle righe dedicate del modulo PDF, salvando il documento pronto direttamente nella cartella della pratica.",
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
    a: "Tutti i documenti delle pratiche sono archiviati su storage crittografato Cloudflare R2 con giurisdizione all'interno dell'Unione Europea (UE). Ogni studio è rigorosamente isolato a livello applicativo e database, i link trasmessi alla segreteria scadono automaticamente dopo 7 giorni e le chiamate AI avvengono su infrastruttura enterprise Google Cloud senza utilizzo dei dati per l'addestramento dei modelli.",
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
      email: "aiorchestratoor@gmail.com",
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
        "Compilatore PDF per moduli AcroForm e scansioni con griglie a quadretti comb e scontorno foto firma",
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
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link
            id="nav-brand-home"
            href="/"
            className="flex items-center gap-2.5 text-slate-950"
          >
            <Image
              src="/icon-192.png"
              alt={`Logo ${APP_NAME}`}
              width={38}
              height={38}
              className="h-9 w-9 rounded-xl shadow-xs"
              priority
            />
            <div>
              <span className="pp-heading block text-base font-extrabold tracking-tight text-slate-950">
                {APP_NAME}
              </span>
              <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
                Istruttoria mutui &amp; moduli PDF per studi
              </span>
            </div>
          </Link>

          <nav
            aria-label="Navigazione principale"
            className="hidden items-center gap-7 text-sm font-medium text-slate-600 lg:flex"
          >
            <a
              id="nav-link-simulatore"
              href="#simulatore"
              className="transition hover:text-slate-950"
            >
              Flusso Operativo
            </a>
            <a
              id="nav-link-confronto"
              href="#confronto"
              className="transition hover:text-slate-950"
            >
              Perché cambia il lavoro
            </a>
            <a
              id="nav-link-risparmio"
              href="#risparmio"
              className="transition hover:text-slate-950"
            >
              Calcolo Ore
            </a>
            <a
              id="nav-link-sicurezza"
              href="#sicurezza"
              className="transition hover:text-slate-950"
            >
              Multi-Studio &amp; GDPR
            </a>
            <a
              id="nav-link-faq"
              href="#faq"
              className="transition hover:text-slate-950"
            >
              Domande Frequenti
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <Link
              id="nav-btn-login"
              href="/login"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 sm:text-sm"
            >
              <LogIn className="h-4 w-4 text-blue-700" />
              <span>Area Studio</span>
            </Link>
            <a
              id="nav-btn-demo"
              href="#contatti"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-800 sm:px-4 sm:text-sm"
            >
              <span>Richiedi Demo</span>
              <ArrowRight className="hidden h-4 w-4 sm:inline" />
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="border-b border-slate-200/80 pt-12 pb-16 sm:pt-16 sm:pb-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-4xl">
              <p className="pp-eyebrow">
                Software Cloud per Studi di Mediazione Creditizia &amp; Broker
                Mutui
              </p>
              <h1 className="pp-display mt-3 text-3xl font-extrabold text-slate-950 sm:text-5xl lg:text-[3.35rem]">
                Dalla raccolta documenti al modulo firmato: l&apos;istruttoria
                mutuo pronta in pochi minuti, non in ore.
              </h1>
              <p className="mt-5 max-w-3xl text-base leading-relaxed text-slate-600 sm:text-lg">
                Prontopratica riordina e rinomina i file dei clienti, verifica
                scadenze e coerenza dei codici fiscali, calcola rata sostenibile
                e LTV, compila al millimetro i moduli PDF con quadretti e foto
                firma scontornata e prepara il pacchetto criptato per la
                segreteria. Configurato su misura per il tuo studio e i tuoi
                broker.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <a
                  id="hero-cta-demo"
                  href="#contatti"
                  className="pp-btn-primary"
                >
                  Prenota una Demo per il tuo Studio
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  id="hero-cta-simulator"
                  href="#simulatore"
                  className="pp-btn-secondary"
                >
                  Esplora il Flusso Interattivo
                </a>
                <Link
                  id="hero-cta-invite"
                  href="/signup"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 px-3 text-sm font-semibold text-slate-700 underline-offset-4 hover:text-blue-800 hover:underline"
                >
                  <UserPlus className="h-4 w-4 text-blue-700" />
                  Hai già un codice invito? Attiva qui
                </Link>
              </div>
            </div>

            {/* Striscia dati operativi verificabili (senza card annidate) */}
            <dl className="mt-12 grid gap-6 border-t border-slate-200 pt-8 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Riconoscimento Documentale
                </dt>
                <dd className="pp-heading mt-1.5 text-2xl font-extrabold text-slate-950">
                  40+ tipologie
                </dd>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Documenti identità, buste paga, CU, 730, Unico, estratti
                  conto, visure, preliminari e APE.
                </p>
              </div>

              <div className="sm:border-l sm:border-slate-200 sm:pl-6">
                <dt className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Compilatore PDF &amp; Scansioni
                </dt>
                <dd className="pp-heading mt-1.5 text-2xl font-extrabold text-slate-950">
                  Griglie |__| &amp; Firme
                </dd>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Allineamento casella per casella su CONSAP, IDD, Privacy e
                  moduli banca, con scontorno foto firma.
                </p>
              </div>

              <div className="lg:border-l lg:border-slate-200 lg:pl-6">
                <dt className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Architettura Multi-Studio
                </dt>
                <dd className="pp-heading mt-1.5 text-2xl font-extrabold text-slate-950">
                  Cartelle su misura
                </dd>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Sottocartelle, checklist, policy banche, account broker e
                  calcolo provvigioni isolati per studio.
                </p>
              </div>

              <div className="sm:border-l sm:border-slate-200 sm:pl-6">
                <dt className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Conformità &amp; Riservatezza
                </dt>
                <dd className="pp-heading mt-1.5 text-2xl font-extrabold text-slate-950">
                  Storage Cloud UE
                </dd>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Archivio europeo R2, link segreteria a scadenza 7 giorni e
                  nessuna lettura della tua casella email.
                </p>
              </div>
            </dl>
          </div>
        </section>

        {/* Simulatore Interattivo 4 Fasi */}
        <section id="simulatore" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-8 max-w-3xl">
              <p className="pp-eyebrow">Prova il Flusso Reale</p>
              <h2 className="pp-heading mt-2 text-2xl font-extrabold text-slate-950 sm:text-4xl">
                Un unico ambiente operativo, dal primo documento al rogito.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                Clicca sulle 4 fasi qui sotto per vedere come lavora
                Prontopratica su una pratica mutuo reale: riordino allegati,
                calcolo reddituale, compilazione quadretti PDF e gestione team.
              </p>
            </div>

            <LandingWorkflowSimulator />
          </div>
        </section>

        {/* Tabella Confronto Strutturata (ottimizzata per lettura rapida B2B + motori GEO) */}
        <section
          id="confronto"
          className="scroll-mt-20 border-y border-slate-200/80 bg-white py-16 sm:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <p className="pp-eyebrow">Confronto Operativo</p>
              <h2 className="pp-heading mt-2 text-2xl font-extrabold text-slate-950 sm:text-4xl">
                Cosa cambia rispetto a cartelle condivise, fogli Excel ed editor
                PDF generici.
              </h2>
            </div>

            <div className="mt-8 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-4 font-semibold text-slate-700">
                      Attività quotidiana in studio
                    </th>
                    <th className="px-5 py-4 font-semibold text-slate-500">
                      Flusso tradizionale (Drive + Excel + PDF manuali)
                    </th>
                    <th className="px-5 py-4 font-bold text-blue-800">
                      Con {APP_NAME}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      Rinomina e smistamento documenti
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      Apertura manuale di ogni file WhatsApp/scanner, rinomina e
                      spostamento a mano tra cartelle
                    </td>
                    <td className="px-5 py-4 font-medium text-slate-900">
                      Classificazione AI automatica, rinomina uniforme e
                      divisione immediata anche per coppie cointestate
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      Controllo scadenze e solleciti cliente
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      Spunta su foglio separato e scrittura manuale della lista
                      documenti mancanti
                    </td>
                    <td className="px-5 py-4 font-medium text-slate-900">
                      Avviso automatico su documenti scaduti o incoerenti e
                      testo sollecito generato in 1 click
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      Compilazione CONSAP, Privacy, IDD e moduli banca
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      Ricopiatura manuale degli stessi dati anagrafici e
                      catastali; testo schiacciato fuori dai quadretti
                    </td>
                    <td className="px-5 py-4 font-medium text-slate-900">
                      Incrocio automatico cartelle + Relazione Broker, una
                      lettera per quadretto, editor drag-and-drop e foto firma
                      scontornata
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      Invio fascicolo in segreteria / istruttoria
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      Allegati pesanti respinti via mail o cartelle cloud senza
                      scadenza né log degli invii
                    </td>
                    <td className="px-5 py-4 font-medium text-slate-900">
                      Link pacchetto crittografato valido 7 giorni (anteprima +
                      ZIP ordinato), via Gmail studio o client email proprio
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-4 font-semibold text-slate-900">
                      Gestione collaboratori, pipeline e rogiti
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      Fogli provvigioni separati dall&apos;archivio pratiche,
                      nessuna visibilità in tempo reale
                    </td>
                    <td className="px-5 py-4 font-medium text-slate-900">
                      Account broker dedicati, CRM appuntamenti/lead, pay-in
                      atteso e calcolo automatico quote sul rogitato
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Calcolatore ROI Ore Studio */}
        <section id="risparmio" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <LandingRoiCalculator />
          </div>
        </section>

        {/* Architettura Multi-Studio, Personalizzazione & Sicurezza GDPR */}
        <section
          id="sicurezza"
          className="scroll-mt-20 border-y border-slate-200/80 bg-white py-16 sm:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <p className="pp-eyebrow">Configurazione Chiavi in Mano &amp; Sicurezza</p>
              <h2 className="pp-heading mt-2 text-2xl font-extrabold text-slate-950 sm:text-4xl">
                Costruito intorno al metodo di lavoro del tuo studio, con
                isolamento totale dei dati.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                Ogni studio riceve il proprio spazio dedicato già pronto con le
                proprie regole operative, senza dover stravolgere le abitudini
                della segreteria o dei collaboratori.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              <article className="rounded-xl border border-slate-200 bg-slate-50/50 p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <Building2 className="h-5 w-5" />
                </div>
                <h3 className="pp-heading mt-4 text-lg font-bold text-slate-950">
                  Ambiente Studio &amp; Broker autonomo
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Ricevi l&apos;account <strong>Admin Studio</strong> già
                  configurato e crei tu stesso le credenziali email e password
                  dei tuoi broker. Ogni collaboratore vede le proprie pratiche e
                  il proprio CRM; la direzione supervisiona l&apos;intero
                  portafoglio.
                </p>
              </article>

              <article className="rounded-xl border border-slate-200 bg-slate-50/50 p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <FolderCheck className="h-5 w-5" />
                </div>
                <h3 className="pp-heading mt-4 text-lg font-bold text-slate-950">
                  Cartelle, Checklist e Banche su misura
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Personalizziamo i nomi delle sottocartelle pratica, le
                  etichette dei documenti richiesti per dipendenti, autonomi e
                  pensionati e il catalogo delle banche partner con le relative
                  policy di credito consultabili dai broker.
                </p>
              </article>

              <article className="rounded-xl border border-slate-200 bg-slate-50/50 p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Lock className="h-5 w-5" />
                </div>
                <h3 className="pp-heading mt-4 text-lg font-bold text-slate-950">
                  Cloud UE, GDPR e Zero Lettura Email
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Documenti custoditi su Cloudflare R2 in giurisdizione{" "}
                  <strong>Unione Europea</strong>, chiamate AI protette senza
                  addestramento sui dati dei clienti e nessuna lettura della
                  posta in arrivo: l&apos;email dello studio viene usata
                  esclusivamente per inviare.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Domande Frequenti (FAQ SEO + GEO) */}
        <section id="faq" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="pp-eyebrow">Domande Frequenti</p>
              <h2 className="pp-heading mt-2 text-2xl font-extrabold text-slate-950 sm:text-4xl">
                Tutto quello che serve sapere prima di attivare lo studio
              </h2>
            </div>

            <div className="mt-10 space-y-3">
              {FAQ_ITEMS.map((item, idx) => (
                <details
                  key={item.q}
                  id={`faq-item-${idx + 1}`}
                  open={idx === 0}
                  className="pp-faq-item group rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-2xs"
                >
                  <summary className="flex list-none items-center justify-between gap-4 text-left text-base font-bold text-slate-950">
                    <span>{item.q}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 border-t border-slate-100 pt-3 text-sm leading-relaxed text-slate-600">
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
          className="scroll-mt-20 border-t border-slate-200/80 bg-slate-100/70 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
              <div className="space-y-5 lg:col-span-5">
                <p className="pp-eyebrow">Attivazione &amp; Demo Dedicata</p>
                <h2 className="pp-heading text-2xl font-extrabold text-slate-950 sm:text-4xl">
                  Porta il tuo studio su {APP_NAME}.
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                  Ti mostriamo la piattaforma dal vivo sui moduli PDF che usi
                  ogni giorno e prepariamo il tuo ambiente studio con la
                  struttura di cartelle, banche e posti broker adatta al tuo
                  team.
                </p>

                <ul className="space-y-3 pt-1 text-sm text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Setup iniziale personalizzato:</strong> cartelle
                      pratica, checklist documenti e banche configurate sulla
                      tua operatività.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Attivazione immediata via link invito:</strong>{" "}
                      nessuna installazione sui PC dello studio, operativo da
                      subito su browser e mobile.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Guida interattiva integrata:</strong> pratica di
                      prova inclusa per formare i nuovi broker in 10 minuti.
                    </span>
                  </li>
                </ul>

                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
                  <p className="font-semibold text-slate-900">
                    Sei già cliente o hai ricevuto un link di attivazione?
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-3 font-semibold">
                    <Link
                      id="contact-link-login"
                      href="/login"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Accedi alla Dashboard Studio
                    </Link>
                    <span>·</span>
                    <Link
                      id="contact-link-signup"
                      href="/signup"
                      className="inline-flex items-center gap-1 text-slate-800 hover:underline"
                    >
                      <FilePenLine className="h-3.5 w-3.5" />
                      Attiva con Codice Invito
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
      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-blue-700" />
              <span>{APP_NAME}</span>
            </div>
            <p>
              Piattaforma cloud per l&apos;istruttoria documentale mutui e la
              compilazione assistita di moduli PDF per studi di mediazione
              creditizia.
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
              Scheda AI (llms.txt)
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
