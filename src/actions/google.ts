"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { clearAllGoogleConnections } from "@/lib/google/auth";

/** Scollega l'account Google di invio pacchetti dello studio attivo. */
export async function disconnectGoogleAction(): Promise<void> {
  const session = await requireAdmin();
  await clearAllGoogleConnections(session.studioId);
  revalidatePath("/dashboard/settings");
}
