"use server";

import { requireAdmin } from "@/lib/auth";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import {
  executeDriveMigration,
  type MigrationExecutionResult,
} from "@/lib/drive-migration/engine";
import { revalidatePath } from "next/cache";

export async function runDriveMigrationAction(params: {
  dryRun: boolean;
}): Promise<MigrationExecutionResult> {
  const session = await requireAdmin();
  if (session.studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
    throw new Error("Migrazione Drive storica disponibile solo per Euroansa Inzago");
  }
  const res = await executeDriveMigration({ dryRun: params.dryRun });
  if (!params.dryRun && res.ok) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/applications");
    revalidatePath("/dashboard/rogitate");
    revalidatePath("/dashboard/files");
    revalidatePath("/dashboard/settings");
  }
  return res;
}
