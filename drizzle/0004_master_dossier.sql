-- Master Dossier cached JSONB for PDF compiler
ALTER TABLE "applications"
  ADD COLUMN IF NOT EXISTS "master_dossier" jsonb;
