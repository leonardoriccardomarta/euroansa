-- State Immutability Lock: prevent automated routines from overriding manually set statuses, folders, or document labels
ALTER TABLE "applications"
  ADD COLUMN IF NOT EXISTS "is_manually_locked" boolean DEFAULT false NOT NULL;

ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "is_manually_locked" boolean DEFAULT false NOT NULL;
