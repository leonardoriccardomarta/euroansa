"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import {
  listConnectedGoogleUsers,
  oauthClientFromRefreshToken,
} from "@/lib/google/auth";
import {
  importClosedPracticesFromDrive,
  reclassifyImportedDocuments,
} from "@/lib/resources/import-closed-practices";

export async function syncClosedPracticesFromDriveAction() {
  const session = await requireAdmin();
  if (session.studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
    return { error: "Importazione storica Drive disponibile solo per Euroansa Inzago." };
  }
  const connected = await listConnectedGoogleUsers(DEFAULT_EUROANSA_STUDIO_ID);
  if (!connected[0]?.googleRefreshToken) {
    return {
      error:
        "Google ufficio non collegato. Impostazioni → Collega Google, poi riprova.",
    };
  }
  const auth = oauthClientFromRefreshToken(connected[0].googleRefreshToken);
  const result = await importClosedPracticesFromDrive({ auth, year: 2026 });
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/rogitate");
  revalidatePath("/dashboard/files");
  revalidatePath("/dashboard/risorse");
  return { ok: true as const, ...result };
}

/** Solo riclassifica tipi da nome file + checklist (senza ridepositare da Drive). */
export async function reclassifyImportedDocsAction() {
  const session = await requireAdmin();
  if (session.studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
    return { error: "Operazione storica disponibile solo per Euroansa Inzago." };
  }
  const result = await reclassifyImportedDocuments();
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/rogitate");
  revalidatePath("/dashboard/risorse");
  return { ok: true as const, ...result };
}
