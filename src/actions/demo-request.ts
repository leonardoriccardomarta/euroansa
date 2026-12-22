"use server";

import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import {
  getOfficeGoogleHub,
  oauthClientFromRefreshToken,
} from "@/lib/google/auth";
import { sendGmailHtml } from "@/lib/google/gmail";

const DEMO_INBOX = "aiorchestratoor@gmail.com";

function esc(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Richiesta demo dalla landing (pubblica). Invia una mail alla casella
 * del team usando l'account Google collegato allo studio principale.
 */
export async function submitDemoRequestAction(input: {
  studioName: string;
  city: string;
  teamSize: string;
  contact: string;
  notes?: string;
  website?: string; // honeypot
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (input.website) return { ok: true }; // bot: finto successo

  const studioName = input.studioName.trim().slice(0, 120);
  const city = input.city.trim().slice(0, 80);
  const contact = input.contact.trim().slice(0, 120);
  const teamSize = input.teamSize.trim().slice(0, 80);
  const notes = (input.notes ?? "").trim().slice(0, 1500);
  if (!studioName || !city || contact.length < 5) {
    return { ok: false, error: "Compila nome studio, città e un contatto valido." };
  }

  try {
    const hub = await getOfficeGoogleHub(DEFAULT_EUROANSA_STUDIO_ID);
    if (!hub?.googleRefreshToken) {
      return { ok: false, error: "Invio non disponibile al momento." };
    }
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px">
<h3>Richiesta demo Prontopratica</h3>
<p><b>Studio:</b> ${esc(studioName)}<br/>
<b>Città:</b> ${esc(city)}<br/>
<b>Team:</b> ${esc(teamSize)}<br/>
<b>Contatto:</b> ${esc(contact)}</p>
${notes ? `<p><b>Note:</b><br/>${esc(notes).replace(/\n/g, "<br/>")}</p>` : ""}
</div>`;
    await sendGmailHtml(
      {
        to: DEMO_INBOX,
        subject: `Richiesta demo Prontopratica — ${studioName}`,
        html,
      },
      oauthClientFromRefreshToken(hub.googleRefreshToken),
    );
    return { ok: true };
  } catch (err) {
    console.error("demo request failed", err);
    return { ok: false, error: "Invio non riuscito." };
  }
}
