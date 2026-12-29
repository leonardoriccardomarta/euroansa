import { createHmac, timingSafeEqual } from "crypto";
import type { StudioBillingPaymentMethodMode } from "@/db/schema";

const STRIPE_API_BASE = "https://api.stripe.com/v1";

function getStripeSecretKey(): string {
  const key = process.env.STRIPE_SECRET_KEY?.trim() || "";
  if (!key) {
    throw new Error(
      "Chiave STRIPE_SECRET_KEY non ancora configurata nelle variabili d'ambiente.",
    );
  }
  return key;
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

async function stripeRequest<T>(
  path: string,
  method: "GET" | "POST" | "DELETE",
  body?: URLSearchParams,
): Promise<T> {
  const secretKey = getStripeSecretKey();
  const res = await fetch(`${STRIPE_API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...(body
        ? { "Content-Type": "application/x-www-form-urlencoded" }
        : {}),
    },
    ...(body ? { body: body.toString() } : {}),
    cache: "no-store",
  });

  const json = (await res.json()) as T & {
    error?: { message?: string; code?: string; param?: string };
  };

  if (!res.ok) {
    const rawMsg = json?.error?.message || `Errore Stripe HTTP ${res.status}`;
    if (
      rawMsg.toLowerCase().includes("sepa_debit") &&
      (rawMsg.toLowerCase().includes("invalid") ||
        rawMsg.toLowerCase().includes("activated") ||
        rawMsg.toLowerCase().includes("enabled"))
    ) {
      throw new Error(
        "Addebito Diretto SEPA (IBAN) non ancora attivo sul tuo account Stripe: attivalo in Stripe Dashboard → Impostazioni → Metodi di pagamento → SEPA Direct Debit (oppure seleziona 'SEPA + Carta' in Centrale Operativa).",
      );
    }
    throw new Error(rawMsg);
  }

  return json;
}

export interface StripeCustomerObject {
  id: string;
  email?: string | null;
  name?: string | null;
}

export interface StripeCheckoutSessionObject {
  id: string;
  url?: string | null;
  status?: string | null;
  payment_status?: "paid" | "unpaid" | "no_payment_required";
  customer?: string | { id: string } | null;
  subscription?: string | { id: string } | null;
  client_reference_id?: string | null;
  metadata?: Record<string, string>;
}

export interface StripeSubscriptionObject {
  id: string;
  status:
    | "incomplete"
    | "incomplete_expired"
    | "trialing"
    | "active"
    | "past_due"
    | "canceled"
    | "unpaid"
    | "paused";
  customer?: string | { id: string } | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  trial_end?: number | null;
  metadata?: Record<string, string>;
  items?: {
    data?: Array<{
      current_period_end?: number;
    }>;
  };
}

export interface StripeTaxRateObject {
  id: string;
  active: boolean;
  display_name: string;
  percentage: number;
  inclusive: boolean;
  country?: string | null;
}

const cachedVatTaxRateByMode = new Map<string, string>();

/**
 * Restituisce (o crea automaticamente al primo utilizzo, a costo 0 € senza il +0,5% di Stripe Tax)
 * l'aliquota fiscale fissa Stripe "IVA 22%" esclusa (`inclusive: false`), separata tra Test e Live mode.
 */
async function getOrCreateItalianVat22TaxRateId(): Promise<string> {
  const envOverride = process.env.STRIPE_ITALIAN_VAT_TAX_RATE_ID?.trim();
  if (envOverride) {
    return envOverride;
  }

  const secretKey = getStripeSecretKey();
  const modeCacheKey = secretKey.startsWith("sk_live_") ? "live" : "test";
  const cached = cachedVatTaxRateByMode.get(modeCacheKey);
  if (cached) {
    return cached;
  }

  const existingList = await stripeRequest<{ data?: StripeTaxRateObject[] }>(
    "/tax_rates?active=true&limit=100",
    "GET",
  );

  const match = (existingList.data ?? []).find(
    (rate) =>
      rate.active &&
      !rate.inclusive &&
      Math.abs(Number(rate.percentage) - 22) < 0.001 &&
      (rate.country === "IT" ||
        rate.display_name.trim().toUpperCase() === "IVA"),
  );

  if (match?.id) {
    cachedVatTaxRateByMode.set(modeCacheKey, match.id);
    return match.id;
  }

  const createForm = new URLSearchParams();
  createForm.set("display_name", "IVA");
  createForm.set("description", "IVA 22%");
  createForm.set("percentage", "22");
  createForm.set("inclusive", "false");
  createForm.set("country", "IT");
  createForm.set("jurisdiction", "IT");

  const created = await stripeRequest<StripeTaxRateObject>(
    "/tax_rates",
    "POST",
    createForm,
  );

  cachedVatTaxRateByMode.set(modeCacheKey, created.id);
  return created.id;
}

export async function createOrEnsureStripeCustomer(params: {
  existingCustomerId?: string | null;
  studioId: string;
  studioName: string;
  studioCity: string;
  adminEmail: string;
}): Promise<string> {
  if (params.existingCustomerId?.trim()) {
    try {
      const existing = await stripeRequest<StripeCustomerObject & { deleted?: boolean }>(
        `/customers/${encodeURIComponent(params.existingCustomerId.trim())}`,
        "GET",
      );
      if (existing?.id && !existing.deleted) {
        return existing.id;
      }
    } catch {
      // Se il customer apparteneva a test mode o è stato rimosso, ne creiamo uno nuovo pulito
    }
  }

  const form = new URLSearchParams();
  form.set("name", params.studioName);
  if (params.adminEmail) form.set("email", params.adminEmail);
  form.set("preferred_locales[0]", "it");
  form.set("metadata[studio_id]", params.studioId);
  form.set("metadata[city]", params.studioCity);

  const created = await stripeRequest<StripeCustomerObject>(
    "/customers",
    "POST",
    form,
  );
  return created.id;
}

/**
 * Crea la sessione Stripe Checkout dinamica per lo studio (importi netti B2B + IVA 22% calcolata
 * automaticamente da Stripe tramite Tax Rate gratuita senza lo 0,5% extra di Stripe Tax):
 * - Se `setupFeeCents > 0` e `monthlyFeeCents > 0`:
 *   1) Addebita SUBITO il Setup una tantum + IVA 22% ("Setup e Attivazione Prontopratica — 1° mese incluso")
 *   2) Crea l'abbonamento mensile ricorrente (+ IVA 22%) che parte esattamente 30 giorni dopo il pagamento
 *      (`subscription_data[trial_period_days] = 30`, SENZA sommare eventuali giorni residui della prova gratuita!).
 * - Se `setupFeeCents === 0` e `monthlyFeeCents > 0`:
 *   Addebita subito il 1° mese + IVA 22% e rinnova ogni mese dalla data del pagamento.
 * - Se `setupFeeCents > 0` e `monthlyFeeCents === 0`:
 *   Pagamento unico `mode = payment` + IVA 22%.
 */
export async function createStudioStripeCheckoutSession(params: {
  customerId: string;
  studioId: string;
  studioName: string;
  setupFeeCents: number;
  monthlyFeeCents: number;
  paymentMethodMode: StudioBillingPaymentMethodMode;
  /** Codice Destinatario SDI (7 caratteri), vuoto se si usa la PEC */
  sdiCode?: string;
  /** PEC di fatturazione, vuota se si usa il Codice Destinatario */
  pec?: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ id: string; url: string }> {
  const setupCents = Math.max(0, Math.round(params.setupFeeCents));
  const monthlyCents = Math.max(0, Math.round(params.monthlyFeeCents));

  if (setupCents <= 0 && monthlyCents <= 0) {
    throw new Error(
      "Importo piano pari a 0 €: imposta il Setup o il Canone mensile in Centrale Operativa.",
    );
  }

  const vatTaxRateId = await getOrCreateItalianVat22TaxRateId();

  const sdiCode = params.sdiCode?.trim().toUpperCase() || "";
  const pec = params.pec?.trim().toLowerCase() || "";

  // ProFattura legge SDI/PEC degli abbonamenti dai metadati e dai custom field fattura del cliente
  const invoiceFieldValue = sdiCode || pec;
  if (invoiceFieldValue) {
    const customerForm = new URLSearchParams();
    customerForm.set("invoice_settings[custom_fields][0][name]", "Codice SDI o PEC");
    customerForm.set("invoice_settings[custom_fields][0][value]", invoiceFieldValue);
    await stripeRequest<StripeCustomerObject>(
      `/customers/${encodeURIComponent(params.customerId)}`,
      "POST",
      customerForm,
    );
  }

  const form = new URLSearchParams();
  form.set("customer", params.customerId);
  form.set("client_reference_id", params.studioId);
  form.set("locale", "it");
  form.set("success_url", params.successUrl);
  form.set("cancel_url", params.cancelUrl);
  form.set("billing_address_collection", "required");
  form.set("tax_id_collection[enabled]", "true");
  // P.IVA obbligatoria (dove supportato, Italia inclusa): serve per la fattura elettronica automatica
  form.set("tax_id_collection[required]", "if_supported");
  form.set("customer_update[name]", "auto");
  form.set("customer_update[address]", "auto");
  form.set("metadata[studio_id]", params.studioId);

  // Pagamento unico: ProFattura legge il custom field del Checkout (per gli abbonamenti no: usa i metadati)
  if (monthlyCents <= 0) {
    form.set("custom_fields[0][key]", "codice_sdi_pec");
    form.set("custom_fields[0][label][type]", "custom");
    form.set(
      "custom_fields[0][label][custom]",
      "Codice Destinatario SDI o PEC Fatturazione",
    );
    form.set("custom_fields[0][type]", "text");
    form.set("custom_fields[0][optional]", sdiCode || pec ? "true" : "false");
  }

  // Metodi di pagamento: SEPA Direct Debit (IBAN) prioritario per commissioni minime (~5€ cap)
  if (params.paymentMethodMode === "sepa_only") {
    form.set("payment_method_types[0]", "sepa_debit");
  } else {
    form.set("payment_method_types[0]", "sepa_debit");
    form.set("payment_method_types[1]", "card");
  }

  if (monthlyCents > 0) {
    form.set("mode", "subscription");
    form.set("subscription_data[metadata][studio_id]", params.studioId);
    if (sdiCode) form.set("subscription_data[metadata][codice_sdi]", sdiCode);
    if (pec) form.set("subscription_data[metadata][pec]", pec);

    let idx = 0;
    if (setupCents > 0) {
      // Voce 1 (addebitata subito al checkout): Setup netto + IVA 22% con 1° mese incluso
      form.set(`line_items[${idx}][quantity]`, "1");
      form.set(`line_items[${idx}][tax_rates][0]`, vatTaxRateId);
      form.set(`line_items[${idx}][price_data][currency]`, "eur");
      form.set(
        `line_items[${idx}][price_data][unit_amount]`,
        String(setupCents),
      );
      form.set(
        `line_items[${idx}][price_data][product_data][name]`,
        `Setup e Attivazione Prontopratica — ${params.studioName} (1° mese incluso)`,
      );
      form.set(
        `line_items[${idx}][price_data][product_data][description]`,
        "Configurazione studio, attivazione multi-utente e primo mese di utilizzo incluso.",
      );
      idx += 1;

      // Il canone mensile ricorrente parte esattamente 30 giorni dopo il pagamento (senza aggiungere giorni di prova residui)
      form.set("subscription_data[trial_period_days]", "30");
    }

    // Voce ricorrente mensile (+ IVA 22% ad ogni rinnovo)
    form.set(`line_items[${idx}][quantity]`, "1");
    form.set(`line_items[${idx}][tax_rates][0]`, vatTaxRateId);
    form.set(`line_items[${idx}][price_data][currency]`, "eur");
    form.set(
      `line_items[${idx}][price_data][unit_amount]`,
      String(monthlyCents),
    );
    form.set(`line_items[${idx}][price_data][recurring][interval]`, "month");
    form.set(
      `line_items[${idx}][price_data][product_data][name]`,
      `Abbonamento Mensile Prontopratica — ${params.studioName}`,
    );
  } else {
    // Solo pagamento una tantum (+ IVA 22%)
    form.set("mode", "payment");
    if (sdiCode) form.set("payment_intent_data[metadata][codice_sdi]", sdiCode);
    if (pec) form.set("payment_intent_data[metadata][pec]", pec);
    form.set("line_items[0][quantity]", "1");
    form.set("line_items[0][tax_rates][0]", vatTaxRateId);
    form.set("line_items[0][price_data][currency]", "eur");
    form.set("line_items[0][price_data][unit_amount]", String(setupCents));
    form.set(
      "line_items[0][price_data][product_data][name]",
      `Attivazione Prontopratica — ${params.studioName}`,
    );
  }

  const session = await stripeRequest<StripeCheckoutSessionObject>(
    "/checkout/sessions",
    "POST",
    form,
  );

  if (!session.url) {
    throw new Error("Stripe non ha restituito l'URL di pagamento.");
  }

  return { id: session.id, url: session.url };
}

export async function retrieveStripeCheckoutSession(
  sessionId: string,
): Promise<StripeCheckoutSessionObject> {
  return stripeRequest<StripeCheckoutSessionObject>(
    `/checkout/sessions/${encodeURIComponent(sessionId)}`,
    "GET",
  );
}

export async function retrieveStripeSubscription(
  subscriptionId: string,
): Promise<StripeSubscriptionObject> {
  return stripeRequest<StripeSubscriptionObject>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    "GET",
  );
}

export async function createStudioStripePortalSession(params: {
  customerId: string;
  returnUrl: string;
}): Promise<{ url: string }> {
  const form = new URLSearchParams();
  form.set("customer", params.customerId);
  form.set("return_url", params.returnUrl);
  form.set("locale", "it");

  const portal = await stripeRequest<{ url?: string }>(
    "/billing_portal/sessions",
    "POST",
    form,
  );
  if (!portal.url) {
    throw new Error("Impossibile aprire il Portale Fatturazione Stripe.");
  }
  return { url: portal.url };
}

export async function cancelStripeSubscriptionBestEffort(
  subscriptionId: string | null | undefined,
): Promise<void> {
  if (!subscriptionId?.trim() || !isStripeConfigured()) return;
  try {
    await stripeRequest(
      `/subscriptions/${encodeURIComponent(subscriptionId.trim())}`,
      "DELETE",
    );
  } catch {
    // Best-effort quando si elimina uno studio da Centrale Operativa
  }
}

/**
 * Verifica crittografica HMAC-SHA256 dell'header `Stripe-Signature` (tolleranza anti-replay 300s).
 */
export function verifyStripeWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  webhookSecret: string;
}): boolean {
  if (!params.signatureHeader || !params.webhookSecret) return false;

  const parts = params.signatureHeader.split(",").map((p) => p.trim());
  let timestamp = "";
  const signatures: string[] = [];

  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const k = part.slice(0, eqIdx);
    const v = part.slice(eqIdx + 1);
    if (k === "t") timestamp = v;
    if (k === "v1") signatures.push(v);
  }

  if (!timestamp || signatures.length === 0) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;
  const ageSec = Math.abs(Math.floor(Date.now() / 1000) - tsNum);
  if (ageSec > 300) return false;

  const signedPayload = `${timestamp}.${params.rawBody}`;
  const expectedHex = createHmac("sha256", params.webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  for (const sig of signatures) {
    try {
      const sigBuf = Buffer.from(sig, "hex");
      if (
        sigBuf.length === expectedBuf.length &&
        timingSafeEqual(sigBuf, expectedBuf)
      ) {
        return true;
      }
    } catch {
      // ignore malformed hex
    }
  }
  return false;
}
