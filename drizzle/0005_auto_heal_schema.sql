-- Auto-heal schema: ensure application_status enum values exist in PostgreSQL
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'IN_ATTESA_DOCUMENTI';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'DOCUMENTI_INCOMPLETI';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'COMPLETA_DA_INOLTRARE';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'INVIATA_IN_BANCA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'DELIBERATA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'PERIZIA_INCARICATA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'PREPARAZIONE_ATTO';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'DELIBERA_FINALE';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'ROGITATA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'IN_ATTESA_RISCONTRO_CLIENTE';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'ANNULLATA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'ANOMALIA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'INVIATA_A_SEGRETERIA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'DELIBERA_REDDITUALE';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'PERIZIA_PRESA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'PERIZIA_EFFETTUATA';
ALTER TYPE "application_status" ADD VALUE IF NOT EXISTS 'PERITO_NOMINATO';

-- Auto-heal schema: ensure couple practice and audit columns exist
ALTER TABLE "applications"
  ADD COLUMN IF NOT EXISTS "is_couple" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "co_applicant_name" varchar(255),
  ADD COLUMN IF NOT EXISTS "co_applicant_fiscal_code" varchar(16),
  ADD COLUMN IF NOT EXISTS "couple_subject_key" text,
  ADD COLUMN IF NOT EXISTS "applicant_fiscal_codes" text[] DEFAULT '{}' NOT NULL,
  ADD COLUMN IF NOT EXISTS "email_thread_ids" text[] DEFAULT '{}' NOT NULL,
  ADD COLUMN IF NOT EXISTS "required_document_types" text[] DEFAULT '{}' NOT NULL,
  ADD COLUMN IF NOT EXISTS "storage_folders" text[] DEFAULT '{}' NOT NULL,
  ADD COLUMN IF NOT EXISTS "relazione_storage_key" text,
  ADD COLUMN IF NOT EXISTS "relazione_file_name" text,
  ADD COLUMN IF NOT EXISTS "relazione_uploaded_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "package_token" text,
  ADD COLUMN IF NOT EXISTS "package_token_expires_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "is_test" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "sent_to_secretary_by_user_id" uuid,
  ADD COLUMN IF NOT EXISTS "sent_to_secretary_by_name" text,
  ADD COLUMN IF NOT EXISTS "last_pipeline_error" text,
  ADD COLUMN IF NOT EXISTS "last_pipeline_error_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "provenance" varchar(255),
  ADD COLUMN IF NOT EXISTS "bank_name" varchar(255),
  ADD COLUMN IF NOT EXISTS "operation_type" varchar(120),
  ADD COLUMN IF NOT EXISTS "phone" varchar(40),
  ADD COLUMN IF NOT EXISTS "loan_amount" real,
  ADD COLUMN IF NOT EXISTS "property_amount" real,
  ADD COLUMN IF NOT EXISTS "ltv_percent" real,
  ADD COLUMN IF NOT EXISTS "notary_name" varchar(255),
  ADD COLUMN IF NOT EXISTS "appraiser_name" varchar(255),
  ADD COLUMN IF NOT EXISTS "commission_client" real,
  ADD COLUMN IF NOT EXISTS "commission_bank" real,
  ADD COLUMN IF NOT EXISTS "commission_policy" real,
  ADD COLUMN IF NOT EXISTS "commission_cqs" real,
  ADD COLUMN IF NOT EXISTS "commission_loans" real,
  ADD COLUMN IF NOT EXISTS "commission_notary" real,
  ADD COLUMN IF NOT EXISTS "broker_share_percent" real,
  ADD COLUMN IF NOT EXISTS "rogito_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "audit_privacy" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "audit_contract_signed" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "audit_institute_sheet" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "audit_ddm_bank" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "audit_originals_verified" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "audit_archive" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "economic_notes" text,
  ADD COLUMN IF NOT EXISTS "relazione_draft_text" text,
  ADD COLUMN IF NOT EXISTS "preventivo_storage_key" text,
  ADD COLUMN IF NOT EXISTS "preventivo_file_name" text,
  ADD COLUMN IF NOT EXISTS "preventivo_data" jsonb,
  ADD COLUMN IF NOT EXISTS "master_dossier" jsonb,
  ADD COLUMN IF NOT EXISTS "is_manually_locked" boolean DEFAULT false;

ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "file_hash" varchar(64),
  ADD COLUMN IF NOT EXISTS "file_size" real,
  ADD COLUMN IF NOT EXISTS "storage_subfolder" text,
  ADD COLUMN IF NOT EXISTS "file_purged" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "kept_for_history" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "analysis_status" varchar(20) DEFAULT 'done' NOT NULL,
  ADD COLUMN IF NOT EXISTS "analysis_claimed_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "custom_label" text,
  ADD COLUMN IF NOT EXISTS "display_order" real DEFAULT 0 NOT NULL;
