import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  pgEnum,
  real,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import type { StudioCustomConfig } from "@/lib/config/studio-config";

export const userRoleEnum = pgEnum("user_role", [
  "SUPER_ADMIN",
  "ADMIN",
  "BROKER",
]);

export const employmentTypeEnum = pgEnum("employment_type", [
  "DIPENDENTE_INDETERMINATO",
  "PARTITA_IVA",
  "PENSIONATO",
  "ALTRO",
]);

export const applicationStatusEnum = pgEnum("application_status", [
  "IN_ATTESA_DOCUMENTI",
  "DOCUMENTI_INCOMPLETI",
  "COMPLETA_DA_INOLTRARE",
  "INVIATA_IN_BANCA",
  "DELIBERATA",
  "PERIZIA_INCARICATA",
  "PREPARAZIONE_ATTO",
  "DELIBERA_FINALE",
  "ROGITATA",
  "IN_ATTESA_RISCONTRO_CLIENTE",
  "ANOMALIA",
  "ANNULLATA",
  // Legacy values kept for database backward compatibility
  "INVIATA_A_SEGRETERIA",
  "DELIBERA_REDDITUALE",
  "PERIZIA_PRESA",
  "PERIZIA_EFFETTUATA",
  "PERITO_NOMINATO",
]);

export const documentTypeEnum = pgEnum("document_type", [
  // Anagrafica
  "CARTA_IDENTITA",
  "TESSERA_SANITARIA",
  "PERMESSO_SOGGIORNO",
  "PASSAPORTO",
  "CERTIFICATO_RESIDENZA",
  "STATO_FAMIGLIA",
  "CERTIFICATO_STATO_LIBERO",
  "ATTO_MATRIMONIO",
  "CERTIFICATO_VEDOVANZA",
  "OMOLOGA_SEPARAZIONE",
  "SENTENZA_DIVORZIO",
  // Reddito dipendenti
  "BUSTA_PAGA_1",
  "BUSTA_PAGA_2",
  "BUSTA_PAGA_3",
  "MODELLO_CUD",
  "MODELLO_730",
  "CUD_730", // legacy (CUD o 730)
  "CONTRATTO_LAVORO",
  "ESTRATTO_CONTRIBUTIVO_INPS",
  "ISEE",
  // Reddito autonomi
  "MODELLO_UNICO",
  "MODELLO_UNICO_1",
  "MODELLO_UNICO_2",
  "VISURA_CAMERALE",
  "CERTIFICATO_PIVA",
  "BILANCINO",
  "FATTURE_EMESSE",
  "F24",
  // Pensionati
  "CEDOLINO_PENSIONE",
  "MODELLO_OBIS_M",
  // Banca
  "ESTRATTO_CONTO",
  "LISTA_MOVIMENTI_3_MESI",
  // Ulteriore / immobile
  "CONTRATTO_AFFITTO",
  "PRELIMINARE_COMPRAVENDITA",
  "ATTO_IMMOBILE",
  "SCHEDE_CATASTALI",
  "POLIZZE_RISPARMIO",
  "CONTRATTI_FINANZIAMENTO",
  "QUIETANZA_RATA_MUTUO",
  "NUMERO_TELEFONO_COMMERCIALISTA",
  "APE",
  "SCONOSCIUTO",
]);

export type BankRrFormula = "GROSS_RATIO" | "NET_AVAILABLE_RATIO";

export type BankScoringRules = {
  formula: BankRrFormula;
  maxRrSingle: number;
  maxRrCouple: number;
  maxRrHighLtv?: number | null;
  maxTotalDebtRatio?: number | null;
  maxLtvStandard: number;
  maxLtvGuaranteed: number;
  maxDurationYears: number;
  maxAgeAtMaturity: number;
  ageReference?: "oldest" | "youngest";
  subsistence1: number;
  subsistence2: number;
  subsistenceExtra: number;
  indicativeTan: number;
  tempContractWeight: number;
  minPivaYears: number;
  policyHighlights?: string[];
};

export type PreScoringBankMatch = {
  slug: string;
  bankName: string;
  status: "ok" | "warning" | "ko";
  maxInstallment: number;
  maxInstallmentByRr: number;
  maxInstallmentBySubsistence: number;
  appliedRrPercent: number;
  formulaLabel: string;
  subsistenceMinimum: number;
  maxDurationByAge: number;
  maxAgeAtMaturity: number;
  maxLtv: number;
  indicativeTanPercent: number;
  estimatedRequestedInstallment: number | null;
  maxLoanCapacity: number;
  reasons: string[];
};

export type PreScoringData = {
  net_monthly_income: number;
  estimated_max_installment: number;
  monthly_obligations: number;
  cud_gross_annual_income: number;
  notes: string[];
  selected_bank_name?: string | null;
  selected_bank_rr_percent?: number | null;
  subsistence_minimum?: number | null;
  applicant_ages?: number[];
  bank_evaluations?: PreScoringBankMatch[];
  master_dossier?: Record<string, unknown> | null;
  /** Se true, lo stato della pratica è stato impostato a mano e nessuna routine automatica può sovrascriverlo */
  isManuallyLocked?: boolean;
};

export type PreventivoData = {
  propertyAmount?: number | null;
  loanAmount?: number | null;
  durationYears?: number | null;
  monthlyInstallment?: number | null;
  ratePercent?: number | null;
  rateNote?: string | null;
  bankName?: string | null;
  productNote?: string | null;
  feeIstruttoria?: number | null;
  feeImposta?: number | null;
  feeMediazione?: number | null;
  feeOther?: number | null;
  feeOtherLabel?: string | null;
  notes?: string | null;
};

export type ExtractedDocumentData = {
  firstName?: string | null;
  lastName?: string | null;
  fiscalCode?: string | null;
  expiryDate?: string | null;
  referenceMonth?: string | null;
  netSalary?: number | null;
  loanDeductions?: number | null;
  grossIncomeAnnual?: number | null;
  bankName?: string | null;
  propertyDetail?: string | null;
  euroansaDocType?: string | null;
  bancaDocType?: string | null;
  /**
   * Altri tipi checklist soddisfatti dallo stesso PDF
   * (es. CI+TS insieme, 3 buste in un file, certificato contestuale).
   */
  alsoCovers?: DocumentType[] | null;
};

export type StudioBillingStatus =
  | "exempt"
  | "trialing"
  | "sepa_processing"
  | "active"
  | "past_due"
  | "unpaid"
  | "canceled";

export type StudioBillingPaymentMethodMode = "sepa_only" | "sepa_and_card";

export const studios = pgTable("studios", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  city: varchar("city", { length: 120 }).notNull().default("Milano"),
  isActive: boolean("is_active").notNull().default(true),
  maxBrokers: integer("max_brokers").notNull().default(5),
  config: jsonb("config").$type<StudioCustomConfig>().notNull().default({}),
  /** Timestamp fisso di inizio prova (non si resetta mai cambiando trialDays) */
  trialStartedAt: timestamp("trial_started_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  /** Giorni totali di prova concessi (0 = prova disattivata / autoterminata subito) */
  trialDays: integer("trial_days").notNull().default(0),
  /** Costo di setup iniziale una tantum in centesimi di euro (1° mese incluso se > 0) */
  setupFeeCents: integer("setup_fee_cents").notNull().default(200000),
  /** Canone mensile ricorrente in centesimi di euro (parte 30 giorni dopo il setup) */
  monthlyFeeCents: integer("monthly_fee_cents").notNull().default(30000),
  /** Metodo pagamento Stripe Checkout: 'sepa_only' (solo IBAN SEPA) | 'sepa_and_card' */
  billingPaymentMethodMode: varchar("billing_payment_method_mode", {
    length: 32,
  })
    .notNull()
    .default("sepa_only"),
  /** Stato abbonamento: exempt | trialing | sepa_processing | active | past_due | unpaid | canceled */
  billingStatus: varchar("billing_status", { length: 32 })
    .notNull()
    .default("trialing"),
  stripeCustomerId: varchar("stripe_customer_id", { length: 120 }),
  stripeSubscriptionId: varchar("stripe_subscription_id", { length: 120 }),
  billingPaidAt: timestamp("billing_paid_at", { withTimezone: true }),
  billingCurrentPeriodEnd: timestamp("billing_current_period_end", {
    withTimezone: true,
  }),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const studioInvites = pgTable("studio_invites", {
  id: uuid("id").defaultRandom().primaryKey(),
  studioId: uuid("studio_id")
    .notNull()
    .references(() => studios.id, { onDelete: "cascade" }),
  code: varchar("code", { length: 64 }).notNull().unique(),
  role: userRoleEnum("role").notNull().default("ADMIN"),
  label: varchar("label", { length: 255 }),
  maxUses: integer("max_uses").notNull().default(1),
  usedCount: integer("used_count").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  studioId: uuid("studio_id").references(() => studios.id, {
    onDelete: "cascade",
  }),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  role: userRoleEnum("role").notNull().default("BROKER"),
  isActive: boolean("is_active").notNull().default(true),
  /** Refresh token OAuth Gmail di questo utente/studio (solo invio pacchetti). */
  googleRefreshToken: text("google_refresh_token"),
  /** Email Gmail collegata. */
  googleEmail: varchar("google_email", { length: 255 }),
  googleConnectedAt: timestamp("google_connected_at", { withTimezone: true }),
  /** Guida interattiva completata / saltata (null = mostrare al primo accesso). */
  tutorialCompletedAt: timestamp("tutorial_completed_at", {
    withTimezone: true,
  }),
  /** Quota su fatturato delle proprie pratiche (es. 0.50 Filip, 0.30 altro). */
  payoutSharePercent: real("payout_share_percent").notNull().default(0.3),
  /**
   * Quota nascosta sul fatturato delle pratiche di ALTRI broker (es. 0.20 Filip).
   * Visibile solo a questo utente (e admin) mai al broker titolare.
   */
  overrideOnOthersPercent: real("override_on_others_percent")
    .notNull()
    .default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const applications = pgTable("applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  studioId: uuid("studio_id").references(() => studios.id, {
    onDelete: "cascade",
  }),
  clientName: varchar("client_name", { length: 255 }).notNull(),
  clientEmail: varchar("client_email", { length: 255 }).notNull(),
  clientFiscalCode: varchar("client_fiscal_code", { length: 16 }),
  /** Mutuo cointestatari (oggetto COPPIA EUROANSA MUTUO). */
  isCouple: boolean("is_couple").notNull().default(false),
  /** Richiedente 2 (co-applicant) nome e CF per pratiche Coppia */
  coApplicantName: varchar("co_applicant_name", { length: 255 }),
  coApplicantFiscalCode: varchar("co_applicant_fiscal_code", { length: 16 }),
  /** Oggetto normalizzato per riagganciare mail successive della stessa coppia. */
  coupleSubjectKey: text("couple_subject_key"),
  /** Tutti i CF dei cointestatari (marito/moglie…). */
  applicantFiscalCodes: text("applicant_fiscal_codes")
    .array()
    .notNull()
    .default([]),
  /** Thread ID e Message-ID email associati per matching risposte */
  emailThreadIds: text("email_thread_ids")
    .array()
    .notNull()
    .default([]),
  employmentType: employmentTypeEnum("employment_type")
    .notNull()
    .default("DIPENDENTE_INDETERMINATO"),
  status: applicationStatusEnum("status")
    .notNull()
    .default("DOCUMENTI_INCOMPLETI"),
  /** Prefisso storage R2: practices/{id} (legacy colonna drive_*) */
  driveFolderId: text("drive_folder_id"),
  /** Link cartella pratica sul sito (dashboard) */
  driveFolderUrl: text("drive_folder_url"),
  preScoringData: jsonb("pre_scoring_data").$type<PreScoringData>(),
  /**
   * Documenti richiesti PER QUESTA pratica (ogni banca/pratica è diversa).
   * Vuoto = checklist non ancora impostata dal broker → pratica incompleta.
   */
  requiredDocumentTypes: text("required_document_types")
    .array()
    .$type<DocumentType[]>()
    .notNull()
    .default([]),
  /** Cartelle storage gestite (stile Drive). Vuoto = usa le predefinite. */
  storageFolders: text("storage_folders").array().notNull().default([]),
  /** Relazione broker obbligatoria prima dell'invio a segreteria */
  relazioneStorageKey: text("relazione_storage_key"),
  relazioneFileName: text("relazione_file_name"),
  relazioneUploadedAt: timestamp("relazione_uploaded_at", { withTimezone: true }),
  /** Token per download pacchetto senza login CRM */
  packageToken: text("package_token"),
  /** Scadenza link pacchetto (tipicamente +7 giorni) */
  packageTokenExpiresAt: timestamp("package_token_expires_at", {
    withTimezone: true,
  }),
  brokerId: uuid("broker_id").references(() => users.id, { onDelete: "set null" }),
  isTest: boolean("is_test").notNull().default(false),
  sentToSecretaryAt: timestamp("sent_to_secretary_at", { withTimezone: true }),
  /** Chi ha inviato l'ultimo pacchetto (null = auto) */
  sentToSecretaryByUserId: uuid("sent_to_secretary_by_user_id").references(
    () => users.id,
    { onDelete: "set null" },
  ),
  sentToSecretaryByName: text("sent_to_secretary_by_name"),
  /** Ultimo errore pipeline (Gemini / Blob / invio segreteria) */
  lastPipelineError: text("last_pipeline_error"),
  lastPipelineErrorAt: timestamp("last_pipeline_error_at", {
    withTimezone: true,
  }),
  /** Provenienza lead / agenzia (tendina da settings) */
  provenance: varchar("provenance", { length: 255 }),
  /** Banca istituto */
  bankName: varchar("bank_name", { length: 255 }),
  /** Es. MUTUO, SURROGA, MUTUO+CQS */
  operationType: varchar("operation_type", { length: 120 }),
  phone: varchar("phone", { length: 40 }),
  loanAmount: real("loan_amount"),
  propertyAmount: real("property_amount"),
  ltvPercent: real("ltv_percent"),
  notaryName: varchar("notary_name", { length: 255 }),
  appraiserName: varchar("appraiser_name", { length: 255 }),
  /** Provvigioni manuali (€)   stile foglio Filip */
  commissionClient: real("commission_client"),
  commissionBank: real("commission_bank"),
  commissionPolicy: real("commission_policy"),
  commissionCqs: real("commission_cqs"),
  commissionLoans: real("commission_loans"),
  commissionNotary: real("commission_notary"),
  /** Quota broker specifica pratica (es. 1.0 per 100%, 0.35 standard; se null usa broker/global) */
  brokerSharePercent: real("broker_share_percent"),
  /** Data rogito (per resoconto mese) */
  rogitoAt: timestamp("rogito_at", { withTimezone: true }),
  /** Audit conformità Euroansa / Kiron */
  auditPrivacy: boolean("audit_privacy").notNull().default(false),
  auditContractSigned: boolean("audit_contract_signed").notNull().default(false),
  auditInstituteSheet: boolean("audit_institute_sheet").notNull().default(false),
  auditDdmBank: boolean("audit_ddm_bank").notNull().default(false),
  auditOriginalsVerified: boolean("audit_originals_verified")
    .notNull()
    .default(false),
  auditArchive: boolean("audit_archive").notNull().default(false),
  economicNotes: text("economic_notes"),
  /** Legacy: non più usato (relazione solo upload manuale) */
  relazioneDraftText: text("relazione_draft_text"),
  /** Preventivo PDF generato */
  preventivoStorageKey: text("preventivo_storage_key"),
  preventivoFileName: text("preventivo_file_name"),
  preventivoData: jsonb("preventivo_data").$type<PreventivoData>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Audit invii a segreteria (chi / quando / token / file scelti). */
export const secretarySendLogs = pgTable("secretary_send_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: uuid("application_id")
    .notNull()
    .references(() => applications.id, { onDelete: "cascade" }),
  sentByUserId: uuid("sent_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  sentByName: varchar("sent_by_name", { length: 255 }).notNull(),
  packageToken: text("package_token").notNull(),
  packageExpiresAt: timestamp("package_expires_at", { withTimezone: true }),
  /** Doc inclusi in questo invio; null = tutti i validi (legacy). */
  selectedDocumentIds: jsonb("selected_document_ids").$type<string[] | null>(),
  emailSubject: text("email_subject"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Coda OCR: intake email salva pending, il cron analizza a pezzi. */
export type DocumentAnalysisStatus =
  | "pending"
  | "processing"
  | "done"
  | "failed";

export const documents = pgTable("documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  applicationId: uuid("application_id")
    .notNull()
    .references(() => applications.id, { onDelete: "cascade" }),
  rawFileName: text("raw_file_name").notNull(),
  renamedFileName: text("renamed_file_name").notNull(),
  documentType: documentTypeEnum("document_type").notNull(),
  /** Pathname Blob privato (legacy colonna drive_*) */
  driveFileId: text("drive_file_id"),
  /** URL download autenticato /api/files/{id} */
  driveFileUrl: text("drive_file_url"),
  /** Hash SHA-256 per deduplica upload */
  fileHash: varchar("file_hash", { length: 64 }),
  /** Dimensione file in byte per deduplica */
  fileSize: real("file_size"),
  /** Nome cartella storage: es. "ALI DOC", "BANCA", "IMMOBILE" */
  storageSubfolder: text("storage_subfolder"),
  isValid: boolean("is_valid").notNull().default(false),
  /** File fisico rimosso da R2; metadati / extracted restano */
  filePurged: boolean("file_purged").notNull().default(false),
  /** Segnato da tenere nello storico a pratica chiusa */
  keptForHistory: boolean("kept_for_history").notNull().default(false),
  /**
   * pending = da Gemini; processing = in corso; done = ok; failed = errore.
   * Doc legacy / upload già analizzati = done.
   */
  analysisStatus: varchar("analysis_status", { length: 20 })
    .$type<DocumentAnalysisStatus>()
    .notNull()
    .default("done"),
  /** Quando è passato a processing (per recuperare run crashati). */
  analysisClaimedAt: timestamp("analysis_claimed_at", { withTimezone: true }),
  extractedData: jsonb("extracted_data").$type<ExtractedDocumentData>(),
  validationIssues: text("validation_issues").array().notNull().default([]),
  /** Etichetta personalizzata (es. DELEGA o tipo libero fuori checklist) */
  customLabel: text("custom_label"),
  /** Posizione manuale drag-and-drop nella cartella */
  displayOrder: real("display_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type BudgetProductTarget = {
  erogato: number;
  pezzi: number;
  rate: number;
};

export type BudgetTargets = {
  mutui: BudgetProductTarget;
  cqs: BudgetProductTarget;
  polizze: BudgetProductTarget;
  prestiti: BudgetProductTarget;
};

export const DEFAULT_BUDGET_TARGETS: BudgetTargets = {
  mutui: { erogato: 3_000_000, pezzi: 30, rate: 0.03 },
  cqs: { erogato: 360_000, pezzi: 15, rate: 0.07 },
  polizze: { erogato: 65_000, pezzi: 25, rate: 0.5 },
  prestiti: { erogato: 50_000, pezzi: 5, rate: 0.05 },
};

export const systemSettings = pgTable("system_settings", {
  id: varchar("id", { length: 50 }).primaryKey().default("global"),
  studioId: uuid("studio_id").references(() => studios.id, {
    onDelete: "cascade",
  }),
  secretaryEmail: varchar("secretary_email", { length: 255 }).notNull(),
  brokerName: varchar("broker_name", { length: 255 }).notNull(),
  autoSendToSecretary: boolean("auto_send_to_secretary").notNull().default(true),
  collaboratorSharePercent: real("collaborator_share_percent")
    .notNull()
    .default(0.35),
  provenanceOptions: text("provenance_options")
    .array()
    .notNull()
    .default([]),
  budgetTargets: jsonb("budget_targets").$type<BudgetTargets>(),
  budgetYear: varchar("budget_year", { length: 4 }).default("2026"),
});

/** Connessione Google OAuth per-studio (solo invio email gmail.send), indipendente dal singolo utente Super-Admin. */
export const studioGoogleConnections = pgTable("studio_google_connections", {
  studioId: uuid("studio_id")
    .primaryKey()
    .references(() => studios.id, { onDelete: "cascade" }),
  googleRefreshToken: text("google_refresh_token").notNull(),
  googleEmail: varchar("google_email", { length: 255 }),
  connectedByUserId: uuid("connected_by_user_id"),
  connectedByEmail: varchar("connected_by_email", { length: 255 }),
  connectedAt: timestamp("connected_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const leadOutcomeEnum = pgEnum("lead_outcome", [
  "NN_RISP",
  "NN_INT",
  "INT",
  "APP",
]);

export const agencyDevPhaseEnum = pgEnum("agency_dev_phase", [
  "CONTATTO",
  "CONSOLIDAMENTO",
]);

/** LEADS   chiamate a freddo */
export const leads = pgTable("leads", {
  id: uuid("id").defaultRandom().primaryKey(),
  studioId: uuid("studio_id").references(() => studios.id, {
    onDelete: "cascade",
  }),
  brokerId: uuid("broker_id").references(() => users.id, { onDelete: "set null" }),
  clientName: varchar("client_name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 40 }),
  email: varchar("email", { length: 255 }),
  provenance: varchar("provenance", { length: 255 }),
  outcome: leadOutcomeEnum("outcome"),
  notes: text("notes"),
  activityMonth: timestamp("activity_month", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** APPUNTAMENTI   prime visite / consulenze */
export const appointments = pgTable("appointments", {
  id: uuid("id").defaultRandom().primaryKey(),
  studioId: uuid("studio_id").references(() => studios.id, {
    onDelete: "cascade",
  }),
  brokerId: uuid("broker_id").references(() => users.id, { onDelete: "set null" }),
  clientName: varchar("client_name", { length: 255 }).notNull(),
  phone: varchar("phone", { length: 40 }),
  email: varchar("email", { length: 255 }),
  provenance: varchar("provenance", { length: 255 }),
  operationType: varchar("operation_type", { length: 120 }),
  amount: real("amount"),
  propertyAmount: real("property_amount"),
  notes: text("notes"),
  hasMandate: boolean("has_mandate").notNull().default(false),
  appointmentAt: timestamp("appointment_at", { withTimezone: true }).notNull(),
  leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
  applicationId: uuid("application_id").references(() => applications.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const resourceCategoryEnum = pgEnum("resource_category", [
  "MODULISTICA",
  "TEMPLATE",
  "POLICY",
  "PORTALI",
  "ALTRO",
]);

/** RISORSE   archivio agenzia (sostituisce Drive modulistica/template) */
export const agencyResources = pgTable("agency_resources", {
  id: uuid("id").defaultRandom().primaryKey(),
  studioId: uuid("studio_id").references(() => studios.id, {
    onDelete: "cascade",
  }),
  title: varchar("title", { length: 255 }).notNull(),
  category: resourceCategoryEnum("category").notNull().default("ALTRO"),
  fileName: text("file_name").notNull(),
  storageKey: text("storage_key").notNull(),
  mimeType: varchar("mime_type", { length: 120 }),
  uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type BankPolicyRow = { label: string; value: string };

/** SCHEDA BANCHE   policy consultabili in-app */
export const bankPolicies = pgTable(
  "bank_policies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studioId: uuid("studio_id").references(() => studios.id, {
      onDelete: "cascade",
    }),
    bankName: varchar("bank_name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull(),
    summary: text("summary"),
    /** Matrice RIEPILOGO (etichetta → valore) */
    rows: jsonb("rows").$type<BankPolicyRow[]>().notNull().default([]),
    /** Testo completo scheda policy istituto */
    detailText: text("detail_text"),
    /** Parametri numerici strutturati per pre-scoring automatico */
    scoringRules: jsonb("scoring_rules").$type<Partial<BankScoringRules> | null>(),
    sortOrder: real("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("bank_policies_studio_slug_idx").on(t.studioId, t.slug)],
);

/** Catalogo master nazionale aggiornabile da Super-Admin caricando circolari/file */
export const globalBankCatalog = pgTable("global_bank_catalog", {
  slug: varchar("slug", { length: 120 }).primaryKey(),
  bankName: varchar("bank_name", { length: 120 }).notNull(),
  summary: text("summary"),
  rows: jsonb("rows").$type<BankPolicyRow[]>().notNull().default([]),
  detailText: text("detail_text"),
  scoringRules: jsonb("scoring_rules").$type<Partial<BankScoringRules> | null>(),
  sortOrder: real("sort_order").notNull().default(0),
  lastSourceFile: text("last_source_file"),
  lastChangeNote: text("last_change_note"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** SVILUPPO   rapporti agenzie immobiliari */
export const agencyDevelopment = pgTable("agency_development", {
  id: uuid("id").defaultRandom().primaryKey(),
  studioId: uuid("studio_id").references(() => studios.id, {
    onDelete: "cascade",
  }),
  brokerId: uuid("broker_id").references(() => users.id, { onDelete: "set null" }),
  name: varchar("name", { length: 255 }).notNull(),
  typology: varchar("typology", { length: 120 }),
  phone: varchar("phone", { length: 40 }),
  email: varchar("email", { length: 255 }),
  ownerName: varchar("owner_name", { length: 255 }),
  phase: agencyDevPhaseEnum("phase").notNull().default("CONTATTO"),
  week1: real("week1").notNull().default(0),
  week2: real("week2").notNull().default(0),
  week3: real("week3").notNull().default(0),
  week4: real("week4").notNull().default(0),
  clientDone: real("client_done").notNull().default(0),
  visitCount: real("visit_count").notNull().default(0),
  appointmentCount: real("appointment_count").notNull().default(0),
  collaboration: real("collaboration").notNull().default(0),
  appCount: real("app_count").notNull().default(0),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const studiosRelations = relations(studios, ({ many }) => ({
  users: many(users),
  invites: many(studioInvites),
  applications: many(applications),
}));

export const studioInvitesRelations = relations(studioInvites, ({ one }) => ({
  studio: one(studios, {
    fields: [studioInvites.studioId],
    references: [studios.id],
  }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  studio: one(studios, {
    fields: [users.studioId],
    references: [studios.id],
  }),
  applications: many(applications),
}));

export const applicationsRelations = relations(applications, ({ one, many }) => ({
  studio: one(studios, {
    fields: [applications.studioId],
    references: [studios.id],
  }),
  broker: one(users, {
    fields: [applications.brokerId],
    references: [users.id],
  }),
  documents: many(documents),
}));

/** Firme scontornate PNG salvate per pratica (abilitate esclusivamente per Euroansa Inzago). */
export const practiceSignatures = pgTable(
  "practice_signatures",
  {
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 32 }).notNull(),
    pngBase64: text("png_base64").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.applicationId, t.role] })],
);

export const documentsRelations = relations(documents, ({ one }) => ({
  application: one(applications, {
    fields: [documents.applicationId],
    references: [applications.id],
  }),
}));

export const practiceSignaturesRelations = relations(
  practiceSignatures,
  ({ one }) => ({
    application: one(applications, {
      fields: [practiceSignatures.applicationId],
      references: [applications.id],
    }),
  }),
);

export type Studio = typeof studios.$inferSelect;
export type StudioInvite = typeof studioInvites.$inferSelect;
export type User = typeof users.$inferSelect;
export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type Application = typeof applications.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type PracticeSignature = typeof practiceSignatures.$inferSelect;
export type SystemSettings = typeof systemSettings.$inferSelect;
export type SecretarySendLog = typeof secretarySendLogs.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type Appointment = typeof appointments.$inferSelect;
export type AgencyDevelopmentRow = typeof agencyDevelopment.$inferSelect;
export type AgencyResource = typeof agencyResources.$inferSelect;
export type BankPolicy = typeof bankPolicies.$inferSelect;
export type DocumentType = (typeof documentTypeEnum.enumValues)[number];
export type EmploymentType = (typeof employmentTypeEnum.enumValues)[number];
export type ApplicationStatus = (typeof applicationStatusEnum.enumValues)[number];
export type LeadOutcomeDb = (typeof leadOutcomeEnum.enumValues)[number];
export type AgencyDevPhase = (typeof agencyDevPhaseEnum.enumValues)[number];
export type ResourceCategory = (typeof resourceCategoryEnum.enumValues)[number];
