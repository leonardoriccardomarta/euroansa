"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import {
  executeMigrateRogitate2026,
  type MigrationRogitate2026Result,
} from "@/lib/resources/migrate-rogitate-2026";

export async function migrateRogitate2026Action(): Promise<MigrationRogitate2026Result> {
  const session = await requireAdmin();
  if (session.studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
    throw new Error("Migrazione storica disponibile solo per Euroansa Inzago");
  }

  const result = await executeMigrateRogitate2026();

  if (result.ok) {
    revalidatePath("/dashboard/rogitate");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/applications");
    revalidatePath("/dashboard/settings");
  }

  return result;
}
