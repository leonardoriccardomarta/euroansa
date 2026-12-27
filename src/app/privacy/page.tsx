import Image from "next/image";
import Link from "next/link";
import { APP_NAME } from "@/lib/brand";

export const metadata = {
  title: "Informativa sulla privacy",
  description: `Informativa sulla privacy e meccanismi di protezione dei dati sensibili di ${APP_NAME}`,
};

export default function PrivacyPage() {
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
          Informativa sulla privacy
        </h1>
        <p className="mt-1 text-[11px] text-slate-500 sm:text-sm">
          Ultimo aggiornamento: 27 dicembre 2026
        </p>
        <p className="mt-1 text-xs font-medium text-slate-700 sm:mt-2 sm:text-sm">
          Gestione pratiche mutuo e protezione dei dati sensibili
        </p>

        <div className="mt-5 space-y-4 text-xs leading-relaxed text-slate-700 sm:mt-8 sm:space-y-6 sm:text-sm">
          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              1. Ruoli del Trattamento
            </h2>
            <p>
              La presente piattaforma è uno strumento gestionale cloud destinato agli studi di mediazione creditizia, ai singoli professionisti e agli operatori autorizzati per l&apos;istruttoria delle pratiche di credito.
            </p>
            <ul className="list-disc space-y-1 pl-4 sm:pl-5">
              <li>
                <strong>Titolari del Trattamento:</strong> I titolari del trattamento dei dati dei clienti finali sono i singoli studi / mediatori creditizi che raccolgono la documentazione e gestiscono il rapporto contrattuale.
              </li>
              <li>
                <strong>Responsabile del Trattamento (Fornitore Tecnico):</strong> Il gestore tecnico dell&apos;infrastruttura software agisce esclusivamente quale Responsabile del Trattamento (ex art. 28 GDPR) su istruzione documentata dei Titolari.
              </li>
            </ul>
            <p>
              Per comunicazioni tecniche, sicurezza o privacy:{" "}
              <a
                className="font-medium text-primary-700 underline"
                href="mailto:supporto@prontopratica.app"
              >
                supporto@prontopratica.app
              </a>
              .
            </p>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              2. Finalità del Servizio
            </h2>
            <p>
              Prontopratica supporta l&apos;operatività degli studi di mediazione creditizia: ricezione, archiviazione crittografata e organizzazione documentale, estrazione assistita dei parametri reddituali, checklist istruttoria, compilazione moduli PDF e invio sicuro dei fascicoli alla segreteria e delle comunicazioni ai clienti.
            </p>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              3. Dati trattati
            </h2>
            <ul className="list-disc space-y-1 pl-4 sm:pl-5">
              <li>
                <strong>Dati degli account operatori:</strong> indirizzo email professionale dell&apos;operatore, nominativo, ruolo, studio di appartenenza, credenziali sottoposte a hashing crittografico e identificativo di sessione tecnico.
              </li>
              <li>
                <strong>Dati delle pratiche e dei clienti finali:</strong> dati anagrafici, codici fiscali, documenti d&apos;identità, buste paga, certificazioni uniche (CU), modelli 730/Unico ed estratti conto bancari acquisiti dai Titolari con idonea base giuridica.
              </li>
              <li>
                <strong>Dati dell&apos;integrazione Google OAuth per solo invio email (opzionale):</strong> indirizzo email dell&apos;account Google collegato dallo studio (<code>https://www.googleapis.com/auth/userinfo.email</code>) e token OAuth limitato esclusivamente all&apos;invio di messaggi email su azione dell&apos;operatore (<code>https://www.googleapis.com/auth/gmail.send</code>), senza alcun accesso in lettura, modifica o cancellazione alla casella di posta.
              </li>
              <li>
                <strong>Log tecnici di sicurezza:</strong> registri di autenticazione, invio pacchetti e audit trail per finalità di sicurezza informatica e prevenzione abusi.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              4. Integrazione Google (Gmail API) e Conformità &quot;Limited Use&quot;
            </h2>
            <p>
              L&apos;integrazione opzionale Google OAuth rispetta il principio del privilegio minimo e richiede esclusivamente gli ambiti{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                https://www.googleapis.com/auth/gmail.send
              </code>{" "}
              e{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                https://www.googleapis.com/auth/userinfo.email
              </code>
              , utilizzati unicamente per:
            </p>
            <ul className="list-disc space-y-1 pl-4 sm:pl-5">
              <li>
                Mostrare all&apos;Amministratore dello Studio nelle Impostazioni quale indirizzo Gmail risulta attualmente collegato (<code>userinfo.email</code>).
              </li>
              <li>
                Inviare, su esplicita azione o configurazione dello studio, le email transazionali contenenti i solleciti documentali ai clienti e i link crittografati dei pacchetti istruttoria alla segreteria direttamente tramite l&apos;indirizzo Gmail dello studio (<code>gmail.send</code>).
              </li>
            </ul>
            <p>
              Prontopratica <strong>non legge, non scarica, non indicizza, non conserva e non modifica</strong> alcuna email presente nella posta in arrivo o nelle altre cartelle Gmail dell&apos;utente.
            </p>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 sm:p-4">
              <p className="font-semibold text-slate-900">
                Dichiarazione di Uso Limitato (Google API Services User Data Policy):
              </p>
              <p className="mt-1">
                L&apos;uso e il trasferimento ad altre applicazioni delle informazioni ricevute dalle API di Google da parte di Prontopratica rispettano rigorosamente la{" "}
                <a
                  className="font-medium text-primary-700 underline"
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google API Services User Data Policy
                </a>
                , inclusi i requisiti di Uso Limitato (Limited Use).
              </p>
              <p className="mt-1.5">
                I dati ottenuti tramite le API di Google Workspace (Gmail API e UserInfo) non vengono mai venduti, non vengono utilizzati per profilazione o annunci pubblicitari, non vengono ceduti a data broker o terze parti non essenziali all&apos;erogazione del servizio e{" "}
                <strong>
                  non vengono mai conservati o utilizzati per sviluppare, migliorare o addestrare modelli di Intelligenza Artificiale e/o Machine Learning generalizzati
                </strong>
                .
              </p>
            </div>
          </section>

          <section id="data-protection-mechanisms" className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              5. Meccanismi di Protezione dei Dati Sensibili e Misure di Sicurezza
            </h2>
            <p>
              Per proteggere i dati sensibili degli utenti, inclusi i token e i dati relativi alle API di Google (<code>gmail.send</code> e <code>userinfo.email</code>) e la documentazione finanziaria delle pratiche, Prontopratica adotta misure di sicurezza tecniche e organizzative rigorose:
            </p>
            <ul className="list-disc space-y-1.5 pl-4 sm:pl-5">
              <li>
                <strong>Crittografia in transito (Encryption in Transit — TLS 1.2 / TLS 1.3):</strong> Tutte le comunicazioni di rete tra il browser dell&apos;utente, i server applicativi di Prontopratica, il database, lo storage documentale e gli endpoint delle Google APIs avvengono esclusivamente tramite connessioni crittografate <strong>HTTPS con protocollo TLS 1.2 o TLS 1.3</strong>, imposizione di HTTP Strict Transport Security (HSTS) e verifica dei certificati digitali.
              </li>
              <li>
                <strong>Crittografia a riposo (Encryption at Rest — AES-256):</strong> Tutti i dati sensibili archiviati, inclusi i token OAuth 2.0 di Google (<code>refresh_token</code>), le credenziali, i metadati delle pratiche e i documenti caricati, sono protetti mediante <strong>crittografia a riposo AES-256</strong> sia sul database cloud PostgreSQL gestito (con volumi crittografati AES-256 e canale SSL obbligatorio) sia sullo storage oggetto Cloudflare R2 (crittografia server-side AES-256 con residenza dei dati nell&apos;Unione Europea).
              </li>
              <li>
                <strong>Protezione Server-Side dei Token OAuth e Autenticazione Sicura:</strong> I parametri OAuth <code>state</code> sono firmati crittograficamente tramite JWT (<code>HS256</code> con scadenza breve di 15 minuti) contro attacchi CSRF. I token di accesso e aggiornamento Google vengono custoditi e utilizzati esclusivamente lato server (server-side) e non vengono mai trasmessi o esposti al browser client. Le password degli operatori sono protette con hashing crittografico unidirezionale (<code>bcrypt</code>) e le sessioni applicative utilizzano cookie <code>HttpOnly</code>, <code>Secure</code> e <code>SameSite=Lax</code>.
              </li>
              <li>
                <strong>Controllo degli Accessi Basato sui Ruoli (RBAC) e Isolamento Multi-Tenant:</strong> L&apos;accesso ai dati è regolato dal principio del privilegio minimo e da un isolamento logico rigoroso per singolo Studio (<code>studioId</code>). Solo gli utenti autenticati con ruolo Amministratore dello Studio possono autorizzare, modificare o revocare il collegamento Gmail OAuth dello studio; nessun altro studio o soggetto esterno può accedere ai token o ai fascicoli.
              </li>
              <li>
                <strong>Condivisione Crittografata a Scadenza, Audit Log e Cancellazione Immediata:</strong> I link dei pacchetti documentali inviati alla segreteria utilizzano token casuali crittografici ad alta entropia (192 bit) con scadenza automatica dopo 7 giorni e accesso ai file tramite URL firmati temporanei. Gli invii e gli eventi critici sono registrati in audit log di sicurezza. Quando lo studio clicca su &quot;Scollega&quot; nelle Impostazioni, i token OAuth Google vengono immediatamente e permanentemente cancellati dal database.
              </li>
            </ul>

            <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-slate-800 sm:p-4">
              <p className="font-semibold text-slate-950">
                Summary of Data Protection Mechanisms for Sensitive Data (Google OAuth &amp; Workspace APIs):
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>
                  <strong>Encryption in Transit:</strong> All data transmitted between user browsers, Prontopratica servers, databases, storage, and Google APIs is encrypted in transit using HTTPS / TLS 1.2 and TLS 1.3 with HSTS enforced.
                </li>
                <li>
                  <strong>Encryption at Rest:</strong> All sensitive data, including Google OAuth 2.0 refresh tokens, user account records, and uploaded mortgage documents, is encrypted at rest using industry-standard AES-256 encryption across our managed PostgreSQL database and EU-hosted Cloudflare R2 object storage.
                </li>
                <li>
                  <strong>Strict Access Controls &amp; Token Protection:</strong> OAuth flows are protected with signed short-lived JWT <code>state</code> tokens; OAuth tokens are stored and executed strictly server-side (never exposed to client-side scripts). User authentication enforces <code>bcrypt</code> password hashing, <code>HttpOnly</code>/<code>Secure</code>/<code>SameSite</code> session cookies, strict multi-tenant studio isolation, and Role-Based Access Control (RBAC).
                </li>
                <li>
                  <strong>Limited Use, AI/ML &amp; Token Revocation:</strong> Prontopratica complies with the Google API Services User Data Policy (including Limited Use). Data accessed via Google Workspace APIs (<code>gmail.send</code>, <code>userinfo.email</code>) is never sold, shared for advertising, or used to develop, improve, or train generalized AI and/or ML models. Disconnecting Google in Studio Settings immediately deletes stored OAuth tokens.
                </li>
              </ul>
            </div>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              6. Infrastruttura Cloud e Modelli AI Documentali
            </h2>
            <p>
              I dati della piattaforma risiedono su fornitori cloud qualificati con garanzie contrattuali ex art. 28 GDPR:
            </p>
            <ul className="list-disc space-y-1 pl-4 sm:pl-5">
              <li>
                <strong>Storage Documentale:</strong> Cloudflare R2 con giurisdizione nell&apos;Unione Europea (UE), crittografia AES-256 a riposo e accesso esclusivo tramite URL firmati a scadenza.
              </li>
              <li>
                <strong>Estrazione Documentale AI:</strong> I soli documenti caricati manualmente dall&apos;operatore nei fascicoli vengono elaborati tramite API enterprise a pagamento su Google Cloud (Gemini API) con esclusione contrattuale di addestramento sui dati dei clienti. Nessun dato proveniente da Gmail API viene inviato a modelli AI.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              7. Conservazione dei Dati e Cancellazione
            </h2>
            <ul className="list-disc space-y-1 pl-4 sm:pl-5">
              <li>
                <strong>Link segreteria a tempo:</strong> I link crittografati dei pacchetti inviati alla segreteria scadono automaticamente dopo 7 giorni dalla generazione.
              </li>
              <li>
                <strong>Conservazione e pulizia:</strong> I file restano archiviati per il solo tempo necessario all&apos;istruttoria della pratica; gli operatori autorizzati dello studio possono eliminare in qualsiasi momento singoli documenti, fascicoli chiusi o scollegare i token email.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5 sm:space-y-2">
            <h2 className="text-sm font-bold text-slate-900 sm:text-lg">
              8. Diritti dell&apos;Interessato e Revoca dell&apos;Accesso Google
            </h2>
            <p>
              Gli interessati possono esercitare i diritti previsti dagli artt. 15–22 del Regolamento UE 2016/679 (accesso, rettifica, cancellazione, limitazione, opposizione) rivolgendosi allo Studio Titolare del Trattamento o scrivendo a{" "}
              <a
                className="font-medium text-primary-700 underline"
                href="mailto:supporto@prontopratica.app"
              >
                supporto@prontopratica.app
              </a>
              .
            </p>
            <p>
              L&apos;Amministratore dello Studio può revocare in qualsiasi momento l&apos;autorizzazione Google OAuth tramite il pulsante <strong>Scollega</strong> nella sezione Impostazioni di Prontopratica (che elimina immediatamente il token salvato) oppure direttamente dalla pagina{" "}
              <a
                className="font-medium text-primary-700 underline"
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noreferrer"
              >
                Sicurezza e autorizzazioni dell&apos;Account Google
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
          <Link href="/terms" className="font-medium text-primary-700 underline">
            Termini di servizio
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
