import { createClient } from "npm:@supabase/supabase-js@2";
import {
  processOrderCustomerNotifications,
  type NotificationSendTransportResult,
} from "../_shared/orderNotifications.ts";

const ALLOWED_EXACT_ORIGINS = new Set<string>([
  "https://lanchonete-martins.sanyr.com.br",
  "https://www.lanchonete-martins.sanyr.com.br",
  "https://lanchonete-martins.vercel.app",
]);

const LOCAL_DEV_ORIGINS = new Set<string>([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return false;
  if (ALLOWED_EXACT_ORIGINS.has(origin)) return true;
  if (Deno.env.get("ALLOW_LOCALHOST_CORS") === "true" && LOCAL_DEV_ORIGINS.has(origin)) {
    return true;
  }
  return false;
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin")?.trim() ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, idempotency-key",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (isAllowedOrigin(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function applyCorsAndSecurityHeaders(req: Request, res: Response): Response {
  const headers = new Headers(res.headers);
  headers.delete("Access-Control-Allow-Origin");
  for (const [k, v] of Object.entries(buildCorsHeaders(req))) {
    headers.set(k, v);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

const baseJsonHeaders = { "Content-Type": "application/json; charset=utf-8" };
const json = (body: unknown, status = 200, extraHeaders?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...baseJsonHeaders, ...extraHeaders } });

function isPrivateOrLocalHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80")) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^0\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  const m172 = /^172\.(\d{1,3})\./.exec(h);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

function sanitizeEvolutionApiUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return "";
    if (parsed.username || parsed.password) return "";
    if (isPrivateOrLocalHost(parsed.hostname)) return "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function extractTrustedClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const hops = xff.split(",").map((s) => s.trim()).filter(Boolean);
    for (let i = hops.length - 1; i >= 0; i--) {
      if (!isPrivateOrLocalHost(hops[i])) return hops[i].slice(0, 64);
    }
    if (hops.length > 0) return hops[hops.length - 1].slice(0, 64);
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}

async function sha256Short(prefix: string, value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${prefix}:${value}`));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 24);
}

async function hashClientIp(req: Request): Promise<string> {
  return sha256Short("martins-rl", extractTrustedClientIp(req));
}

async function enforceOrderRateLimit(req: Request, customerPhone?: string): Promise<Response | null> {
  try {
    const ipHash = await hashClientIp(req);
    const checks: Array<{ key: string; max: number; win: number; msg: string }> = [
      {
        key: `orders:burst:${ipHash}`,
        max: 3,
        win: 60,
        msg: "Muitas tentativas de pedido em sequência. Aguarde alguns instantes e tente novamente.",
      },
      {
        key: `orders:10m:${ipHash}`,
        max: 8,
        win: 600,
        msg: "Limite temporário de pedidos atingido neste dispositivo. Tente novamente em alguns minutos ou fale conosco no WhatsApp.",
      },
      {
        key: "orders:global:1m",
        max: 30,
        win: 60,
        msg: "Sistema com alto volume no momento. Aguarde alguns instantes e tente novamente.",
      },
    ];

    const normPhone = normalizeBrazilWhatsappPhone(customerPhone);
    if (normPhone.length >= 10) {
      const phoneHash = await sha256Short("martins-rl-phone", normPhone);
      checks.push({
        key: `orders:phone:${phoneHash}`,
        max: 4,
        win: 300,
        msg: "Muitos pedidos enviados para este telefone em sequência. Aguarde alguns minutos ou fale conosco no WhatsApp.",
      });
    }

    const results = await Promise.all(
      checks.map((c) =>
        db.rpc("check_api_rate_limit", {
          p_bucket_key: c.key,
          p_max_hits: c.max,
          p_window_seconds: c.win,
        })
      )
    );

    for (let i = 0; i < results.length; i++) {
      const data = results[i].data as { allowed?: boolean; retry_after?: number } | null;
      if (data && data.allowed === false) {
        const retry = String(data.retry_after ?? checks[i].win);
        return json({ error: checks[i].msg }, 429, { "Retry-After": retry });
      }
    }
  } catch (err) {
    console.error("Rate limit check failed:", err);
  }
  return null;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
if (!supabaseUrl || !serviceKey) throw new Error("Missing Supabase server environment variables.");

const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

interface BusinessHourRow {
  weekday: number;
  opens_at: string | null;
  closes_at: string | null;
  delivery_opens_at: string | null;
  delivery_closes_at: string | null;
  is_closed: boolean;
  notes?: string | null;
}

interface KitchenGroupRuntime {
  directGroupEnabled: boolean;
  kitchenDispatchMode: "group" | "dual_whatsapp";
  kitchenGroupJid: string;
  kitchenGroupName: string;
  evolutionApiUrl: string;
  evolutionInstanceId: string;
  evolutionInstanceToken: string;
  evolutionGlobalApiKey: string;
  pixKey: string;
  pixKeyType: string;
}

function publicImage(path: string | null) {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return db.storage.from("product-images").getPublicUrl(path).data.publicUrl;
}

function normalizeBrazilWhatsappPhone(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

function formatMoneyBR(value: unknown): string {
  return Number(value ?? 0).toFixed(2).replace(".", ",");
}

function getLocalClock(timezone: string, now = new Date()): { weekday: number; secondsOfDay: number } {
  const tz = timezone || DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = WEEKDAY_MAP[get("weekday")] ?? now.getUTCDay();
  const rawHour = Number(get("hour"));
  const hour = Number.isFinite(rawHour) ? (rawHour === 24 ? 0 : rawHour) : 0;
  const minute = Number(get("minute")) || 0;
  const second = Number(get("second")) || 0;
  return { weekday, secondsOfDay: hour * 3600 + minute * 60 + second };
}

function parseTimeToSeconds(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3] ?? "0");
  if (h > 24 || m > 59 || s > 59) return null;
  return h * 3600 + m * 60 + s;
}

function formatShortTime(value: string | null | undefined): string {
  return value ? value.slice(0, 5) : "";
}

function getScheduleWindow(row: BusinessHourRow | undefined, deliveryType: "delivery" | "pickup") {
  if (!row || row.is_closed) return null;
  const openStr = deliveryType === "delivery" ? (row.delivery_opens_at ?? row.opens_at) : row.opens_at;
  const closeStr = deliveryType === "delivery" ? (row.delivery_closes_at ?? row.closes_at) : row.closes_at;
  const openSec = parseTimeToSeconds(openStr);
  const closeSec = parseTimeToSeconds(closeStr);
  if (openSec === null || closeSec === null) return null;
  return {
    openSec,
    closeSec,
    openStr: formatShortTime(openStr),
    closeStr: formatShortTime(closeStr),
  };
}

function evaluateBusinessHours(
  hours: BusinessHourRow[],
  timezone: string,
  deliveryType: "delivery" | "pickup" = "delivery",
  now = new Date()
): { withinHours: boolean; reason: string | null; openStr: string | null; closeStr: string | null } {
  if (!hours || hours.length === 0) {
    return {
      withinHours: false,
      reason: "Horário de funcionamento não configurado.",
      openStr: null,
      closeStr: null,
    };
  }

  const { weekday, secondsOfDay } = getLocalClock(timezone, now);
  const todayRow = hours.find((h) => h.weekday === weekday);
  const prevRow = hours.find((h) => h.weekday === (weekday + 6) % 7);

  const prevWindow = getScheduleWindow(prevRow, deliveryType);
  if (prevWindow && prevWindow.closeSec < prevWindow.openSec && secondsOfDay < prevWindow.closeSec) {
    return {
      withinHours: true,
      reason: null,
      openStr: prevWindow.openStr,
      closeStr: prevWindow.closeStr,
    };
  }

  const todayWindow = getScheduleWindow(todayRow, deliveryType);
  if (!todayWindow) {
    return {
      withinHours: false,
      reason:
        deliveryType === "delivery"
          ? "O delivery está indisponível hoje."
          : "A lanchonete está fechada hoje e não está aceitando pedidos.",
      openStr: null,
      closeStr: null,
    };
  }

  if (todayWindow.closeSec > todayWindow.openSec) {
    if (secondsOfDay >= todayWindow.openSec && secondsOfDay < todayWindow.closeSec) {
      return {
        withinHours: true,
        reason: null,
        openStr: todayWindow.openStr,
        closeStr: todayWindow.closeStr,
      };
    }
  } else if (todayWindow.closeSec < todayWindow.openSec) {
    if (secondsOfDay >= todayWindow.openSec) {
      return {
        withinHours: true,
        reason: null,
        openStr: todayWindow.openStr,
        closeStr: todayWindow.closeStr,
      };
    }
  }

  return {
    withinHours: false,
    reason:
      deliveryType === "delivery"
        ? `O delivery funciona das ${todayWindow.openStr} às ${todayWindow.closeStr}.`
        : `A lanchonete está fora do horário de funcionamento (atendimento das ${todayWindow.openStr} às ${todayWindow.closeStr}).`,
    openStr: todayWindow.openStr,
    closeStr: todayWindow.closeStr,
  };
}

async function loadKitchenGroupRuntime(): Promise<KitchenGroupRuntime> {
  const { data: priv } = await db
    .from("restaurant_private_settings")
    .select("pix_key,pix_key_type,assistant_config")
    .eq("id", 1)
    .maybeSingle();

  const cfg = (priv?.assistant_config ?? {}) as Record<string, unknown>;
  const rawJid = typeof cfg.kitchen_group_jid === "string" ? cfg.kitchen_group_jid.trim().toLowerCase() : "";
  const validGroupJid = /^[0-9-]{8,30}@g\.us$/i.test(rawJid) ? rawJid : "";

  const rawMode = String(Deno.env.get("KITCHEN_DISPATCH_MODE") ?? cfg.kitchen_dispatch_mode ?? "")
    .trim()
    .toLowerCase();
  const kitchenDispatchMode: "group" | "dual_whatsapp" =
    rawMode === "dual_whatsapp" || rawMode === "whatsapp" || rawMode === "dual"
      ? "dual_whatsapp"
      : rawMode === "group" || rawMode === "grupo"
        ? "group"
        : validGroupJid
          ? "group"
          : "dual_whatsapp";

  const rawApiUrl =
    Deno.env.get("EVOLUTION_API_URL")?.trim() ||
    (typeof cfg.evolution_api_url === "string" ? cfg.evolution_api_url.trim() : "") ||
    "";
  const evolutionApiUrl = sanitizeEvolutionApiUrl(rawApiUrl);

  const rawInstanceId =
    Deno.env.get("EVOLUTION_INSTANCE_ID")?.trim() ||
    (typeof cfg.evolution_instance_id === "string" ? cfg.evolution_instance_id.trim() : "") ||
    "";
  const evolutionInstanceId = /^[A-Za-z0-9_-]{1,80}$/.test(rawInstanceId) ? rawInstanceId : "";

  const evolutionInstanceToken =
    Deno.env.get("EVOLUTION_INSTANCE_TOKEN")?.trim() ||
    (typeof cfg.evolution_instance_token === "string" ? cfg.evolution_instance_token.trim() : "");

  const evolutionGlobalApiKey =
    Deno.env.get("EVOLUTION_GLOBAL_API_KEY")?.trim() ||
    (typeof cfg.evolution_global_api_key === "string" ? cfg.evolution_global_api_key.trim() : "");

  const directGroupEnabled =
    kitchenDispatchMode === "group" &&
    Boolean(validGroupJid) &&
    Boolean(evolutionApiUrl) &&
    Boolean(evolutionInstanceToken || (evolutionGlobalApiKey && evolutionInstanceId));

  return {
    directGroupEnabled,
    kitchenDispatchMode,
    kitchenGroupJid: validGroupJid,
    kitchenGroupName:
      typeof cfg.kitchen_group_name === "string" && cfg.kitchen_group_name.trim()
        ? cfg.kitchen_group_name.trim()
        : "Pedido dos clientes",
    evolutionApiUrl,
    evolutionInstanceId,
    evolutionInstanceToken,
    evolutionGlobalApiKey,
    pixKey: typeof priv?.pix_key === "string" ? priv.pix_key.trim() : "",
    pixKeyType: typeof priv?.pix_key_type === "string" && priv.pix_key_type.trim() ? priv.pix_key_type.trim() : "Celular",
  };
}

async function resolveEvolutionToken(rt: KitchenGroupRuntime): Promise<string> {
  if (rt.evolutionInstanceToken) return rt.evolutionInstanceToken;
  if (!rt.evolutionApiUrl || !rt.evolutionGlobalApiKey || !rt.evolutionInstanceId) return "";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(
      `${rt.evolutionApiUrl}/instance/info/${encodeURIComponent(rt.evolutionInstanceId)}`,
      {
        method: "GET",
        headers: { Accept: "application/json", apikey: rt.evolutionGlobalApiKey },
        redirect: "error",
        signal: controller.signal,
      }
    );
    if (!res.ok) return "";
    const parsed = await res.json();
    const token = parsed?.data?.token ?? parsed?.token ?? "";
    return typeof token === "string" ? token.trim() : "";
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function sendEvolutionGroupText(
  rt: KitchenGroupRuntime,
  groupJid: string,
  text: string
): Promise<{ ok: boolean; providerMessageId: string | null; error: string | null }> {
  const token = await resolveEvolutionToken(rt);
  if (!rt.evolutionApiUrl || !token) {
    return { ok: false, providerMessageId: null, error: "Instância do WhatsApp não configurada." };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${rt.evolutionApiUrl}/send/text`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: token,
      },
      body: JSON.stringify({ number: groupJid.toLowerCase(), text }),
      redirect: "error",
      signal: controller.signal,
    });
    const rawText = await res.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      // non-json
    }
    if (!res.ok) {
      return {
        ok: false,
        providerMessageId: null,
        error: `Evolution HTTP ${res.status}: ${parsed?.error ?? parsed?.message ?? rawText.slice(0, 200)}`,
      };
    }
    const providerMessageId =
      String(
        parsed?.data?.Info?.ID ??
          parsed?.data?.ID ??
          parsed?.data?.id ??
          parsed?.data?.key?.id ??
          parsed?.ID ??
          parsed?.id ??
          ""
      ).trim() || null;

    return { ok: true, providerMessageId, error: null };
  } catch (err) {
    return {
      ok: false,
      providerMessageId: null,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function sendEvolutionCustomerText(
  rt: KitchenGroupRuntime,
  customerPhone: string,
  text: string
): Promise<NotificationSendTransportResult> {
  const raw = String(customerPhone ?? "").trim();
  if (!raw || raw.toLowerCase().includes("@g.us")) {
    return {
      ok: false,
      providerMessageId: null,
      error: "Telefone de cliente inválido.",
      isAmbiguousTimeout: false,
    };
  }
  const number = normalizeBrazilWhatsappPhone(raw);
  const token = await resolveEvolutionToken(rt);
  if (!rt.evolutionApiUrl || !token || !number) {
    return {
      ok: false,
      providerMessageId: null,
      error: "Instância do WhatsApp de atendimento não configurada.",
      isAmbiguousTimeout: false,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(`${rt.evolutionApiUrl}/send/text`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: token,
      },
      body: JSON.stringify({ number, text }),
      redirect: "error",
      signal: controller.signal,
    });
    const rawText = await res.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      // non-json
    }
    if (!res.ok) {
      return {
        ok: false,
        providerMessageId: null,
        error: `Evolution HTTP ${res.status}: ${parsed?.error ?? parsed?.message ?? rawText.slice(0, 160)}`,
        isAmbiguousTimeout: res.status === 408 || res.status === 504,
      };
    }
    const providerMessageId =
      String(
        parsed?.data?.Info?.ID ??
          parsed?.data?.ID ??
          parsed?.data?.id ??
          parsed?.data?.key?.id ??
          parsed?.ID ??
          parsed?.id ??
          ""
      ).trim() || null;

    return { ok: true, providerMessageId, error: null, isAmbiguousTimeout: false };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      providerMessageId: null,
      error: err instanceof Error ? err.message : String(err),
      isAmbiguousTimeout: isAbort,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getCatalog() {
  const [settingsResult, hoursResult, categoriesResult, productsResult, variantsResult, groupsResult, groupItemsResult, addonsResult, kitchenRt] =
    await Promise.all([
      db.from("restaurant_public_settings").select(
        "name,slogan,phone,whatsapp_phone,address,city,state,delivery_fee,minimum_order,is_open,accepts_pickup,accepts_delivery,payment_methods,estimated_delivery_minutes,logo_path,cover_image_path,instagram_url,delivery_neighborhoods,delivery_eta_min,delivery_eta_max,pickup_eta_min,timezone,delivery_instructions"
      ).eq("id", 1).maybeSingle(),
      db.from("business_hours").select("weekday,opens_at,closes_at,delivery_opens_at,delivery_closes_at,is_closed,notes").order("weekday"),
      db.from("categories").select("id,name,slug,description,image_path,display_order")
        .eq("is_active", true).order("display_order"),
      db.from("products").select("id,category_id,name,slug,description,base_price,image_path,is_available,display_order,preparation_time_minutes")
        .eq("is_active", true).order("display_order"),
      db.from("product_variants").select("id,product_id,name,price,is_available,display_order")
        .eq("is_active", true).order("display_order"),
      db.from("product_addon_groups").select("id,product_id,name,min_selection,max_selection,is_required,display_order")
        .eq("is_active", true).order("display_order"),
      db.from("product_addon_group_items").select("group_id,addon_id,display_order").order("display_order"),
      db.from("addons").select("id,name,description,price,image_path,is_available,display_order")
        .eq("is_active", true).order("display_order"),
      loadKitchenGroupRuntime(),
    ]);

  const errors = [settingsResult.error, hoursResult.error, categoriesResult.error, productsResult.error,
    variantsResult.error, groupsResult.error, groupItemsResult.error, addonsResult.error].filter(Boolean);
  if (errors.length) throw new Error("Não foi possível carregar o catálogo.");

  const businessHours = (hoursResult.data ?? []) as BusinessHourRow[];
  const variants = variantsResult.data ?? [];
  const addons = (addonsResult.data ?? []).filter(a => a.is_available);
  const groupItems = groupItemsResult.data ?? [];
  const groups = groupsResult.data ?? [];
  const categories = (categoriesResult.data ?? []).map(c => ({ ...c, image_url: publicImage(c.image_path) }));
  const products = (productsResult.data ?? []).map(product => ({
    ...product,
    image_url: publicImage(product.image_path),
    variants: variants.filter(v => v.product_id === product.id),
    addon_groups: groups.filter(g => g.product_id === product.id).map(group => ({
      ...group,
      addons: groupItems.filter(gi => gi.group_id === group.id)
        .map(gi => addons.find(a => a.id === gi.addon_id))
        .filter(Boolean).map(a => ({ ...a, image_url: publicImage(a.image_path) })),
    })),
  }));

  let restaurant = null;
  if (settingsResult.data) {
    const rawSettings = settingsResult.data;
    const tz = rawSettings.timezone || DEFAULT_TIMEZONE;
    const deliveryEval = evaluateBusinessHours(businessHours, tz, "delivery");
    const pickupEval = evaluateBusinessHours(businessHours, tz, "pickup");
    const deliveryOpen = Boolean(rawSettings.accepts_delivery) && deliveryEval.withinHours;
    const pickupOpen = Boolean(rawSettings.accepts_pickup) && pickupEval.withinHours;
    const withinBusinessHours = deliveryOpen || pickupOpen;
    const manualIsOpen = Boolean(rawSettings.is_open);
    const normalizedWhatsapp = normalizeBrazilWhatsappPhone(rawSettings.whatsapp_phone) || rawSettings.whatsapp_phone;

    restaurant = {
      ...rawSettings,
      whatsapp_phone: normalizedWhatsapp,
      direct_group_dispatch: kitchenRt.directGroupEnabled,
      is_open: manualIsOpen && withinBusinessHours,
      manual_is_open: manualIsOpen,
      within_business_hours: withinBusinessHours,
      within_delivery_hours: deliveryEval.withinHours,
      within_pickup_hours: pickupEval.withinHours,
      delivery_open_now: manualIsOpen && deliveryOpen,
      pickup_open_now: manualIsOpen && pickupOpen,
      delivery_opens_at: deliveryEval.openStr,
      delivery_closes_at: deliveryEval.closeStr,
      pickup_opens_at: pickupEval.openStr,
      pickup_closes_at: pickupEval.closeStr,
      logo_url: publicImage(rawSettings.logo_path),
      cover_image_url: publicImage(rawSettings.cover_image_path),
    };
  }

  return { restaurant, business_hours: businessHours, categories, products, generated_at: new Date().toISOString() };
}

function buildWhatsAppMessage(order: any, items: any[]) {
  const lines = [
    `*Pedido #${order.order_number} | Lanchonete Martins*`,
    `Cliente: ${order.customer_name}`,
    `Telefone: ${order.customer_phone}`,
    `Entrega: ${order.delivery_type === "delivery" ? "Delivery" : "Retirada"}`,
  ];
  if (order.delivery_type === "delivery") {
    lines.push(`Endereço: ${order.delivery_address ?? ""}`);
    if (order.address_complement) lines.push(`Complemento: ${order.address_complement}`);
    if (order.neighborhood) lines.push(`Bairro: ${order.neighborhood}`);
    if (order.reference_point) lines.push(`Referência: ${order.reference_point}`);
  }
  lines.push("", "*Itens:*");
  for (const item of items) {
    lines.push(`${item.quantity}x ${item.product_name}${item.variant_name ? " (" + item.variant_name + ")" : ""} - R$ ${formatMoneyBR(item.line_total)}`);
    if (item.item_notes) lines.push(`  Observação: ${item.item_notes}`);
    for (const addon of item.addons ?? []) lines.push(`  + ${addon.quantity}x ${addon.addon_name} - R$ ${formatMoneyBR(addon.total_price)}`);
  }
  lines.push(
    "",
    `Subtotal: R$ ${formatMoneyBR(order.subtotal)}`,
    `Entrega: R$ ${formatMoneyBR(order.delivery_fee)}`,
    `*TOTAL: R$ ${formatMoneyBR(order.total)}*`,
    `Pagamento: ${order.payment_method === "pix" ? "Pix" : "Dinheiro"}`
  );
  if (order.change_for) lines.push(`Troco para: R$ ${formatMoneyBR(order.change_for)}`);
  if (order.customer_notes) lines.push(`Observações: ${order.customer_notes}`);
  return lines.join("\n");
}

function sanitizeTicketField(raw: unknown, maxLen = 180): string {
  return String(raw ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[*_~`]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, maxLen);
}

function buildKitchenGroupTicket(order: any, items: any[]): string {
  const normalizedCustomerWa = normalizeBrazilWhatsappPhone(order.customer_phone);
  const lines: string[] = [
    `🍳 *NOVO PEDIDO CONFIRMADO #${order.order_number}*`,
    `━━━━━━━━━━━━━━━━━━`,
    `*Cliente:* ${sanitizeTicketField(order.customer_name, 100)}`,
    `*Telefone:* ${sanitizeTicketField(order.customer_phone, 24)}`,
  ];
  if (normalizedCustomerWa) {
    lines.push(`*WhatsApp do cliente:* https://wa.me/${normalizedCustomerWa}`);
  }
  lines.push(`*Modalidade:* ${order.delivery_type === "delivery" ? "DELIVERY" : "RETIRADA NO BALCÃO"}`);

  if (order.delivery_type === "delivery") {
    lines.push(`*Endereço:* ${sanitizeTicketField(order.delivery_address, 180)}`);
    if (order.address_complement) lines.push(`*Complemento:* ${sanitizeTicketField(order.address_complement, 120)}`);
    if (order.neighborhood) lines.push(`*Bairro:* ${sanitizeTicketField(order.neighborhood, 80)}`);
    if (order.reference_point) lines.push(`*Referência:* ${sanitizeTicketField(order.reference_point, 120)}`);
  }

  lines.push("", "*ITENS DO PEDIDO:*");
  for (const item of items) {
    const variant = item.variant_name ? ` (${sanitizeTicketField(item.variant_name, 60)})` : "";
    lines.push(`• *${item.quantity}x ${sanitizeTicketField(item.product_name, 100)}${variant}* — R$ ${formatMoneyBR(item.line_total)}`);
    for (const ad of item.addons ?? []) {
      lines.push(`   + ${ad.quantity}x ${sanitizeTicketField(ad.addon_name, 80)}`);
    }
    if (item.item_notes) lines.push(`   ⚠️ Obs.: ${sanitizeTicketField(item.item_notes, 200)}`);
  }

  lines.push(
    "",
    `Subtotal: R$ ${formatMoneyBR(order.subtotal)}`,
    `Entrega: ${Number(order.delivery_fee) > 0 ? `R$ ${formatMoneyBR(order.delivery_fee)}` : "Grátis"}`,
    `*TOTAL: R$ ${formatMoneyBR(order.total)}*`,
    `*Pagamento:* ${order.payment_method === "pix" ? "PIX" : "DINHEIRO (na entrega/retirada)"}`
  );
  if (order.change_for) lines.push(`*Levar troco para:* R$ ${formatMoneyBR(order.change_for)}`);
  if (order.customer_notes) lines.push(`*Obs. gerais:* ${sanitizeTicketField(order.customer_notes, 200)}`);
  return lines.join("\n");
}

function buildOptionalCustomerWhatsappMessage(order: any): string {
  if (order.payment_method === "pix") {
    return `Olá! Acabei de fazer o Pedido #${order.order_number} (R$ ${formatMoneyBR(order.total)}) pelo cardápio online e estou enviando o comprovante do Pix.`;
  }
  return `Olá! Acabei de fazer o Pedido #${order.order_number} (R$ ${formatMoneyBR(order.total)}) pelo cardápio online e gostaria de tirar uma dúvida.`;
}

async function handleApiRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const route = url.pathname.split("/").filter(Boolean).at(-1);
  try {
    if (req.method === "GET" && (route === "catalog" || route === "martins-api")) {
      return json(await getCatalog());
    }
    if (req.method === "GET" && route === "health") {
      const { error } = await db
        .from("restaurant_public_settings")
        .select("id")
        .eq("id", 1)
        .maybeSingle();
      return error
        ? json({ ok: false }, 503)
        : json({ ok: true, service: "lanchonete-martins-api" });
    }
    if (req.method === "POST" && (route === "orders" || route === "martins-api")) {
      const contentLen = Number(req.headers.get("content-length") ?? "0");
      if (Number.isFinite(contentLen) && contentLen > 32000) {
        return json({ error: "Pedido excede o tamanho permitido." }, 413);
      }
      const raw = await req.text();
      if (raw.length > 32000) return json({ error: "Pedido excede o tamanho permitido." }, 413);
      let body: any;
      try { body = JSON.parse(raw); } catch { return json({ error: "JSON inválido." }, 400); }
      const orderPayload = body?.p_order ?? body;
      if (!orderPayload || typeof orderPayload !== "object" || Array.isArray(orderPayload)) {
        return json({ error: "Corpo do pedido inválido." }, 400);
      }
      const rateLimitResp = await enforceOrderRateLimit(
        req,
        typeof orderPayload.customer_phone === "string" ? orderPayload.customer_phone : undefined
      );
      if (rateLimitResp) return rateLimitResp;

      const [settingsResult, hoursResult, kitchenRt] = await Promise.all([
        db.from("restaurant_public_settings")
          .select("is_open,accepts_delivery,accepts_pickup,whatsapp_phone,timezone").eq("id", 1).single(),
        db.from("business_hours")
          .select("weekday,opens_at,closes_at,delivery_opens_at,delivery_closes_at,is_closed").order("weekday"),
        loadKitchenGroupRuntime(),
      ]);
      if (settingsResult.error) throw settingsResult.error;
      if (hoursResult.error) throw hoursResult.error;

      const settings = settingsResult.data;
      if (!settings.is_open) return json({ error: "A lanchonete está fechada e não está aceitando pedidos agora." }, 409);

      const tz = settings.timezone ?? DEFAULT_TIMEZONE;
      const hours = (hoursResult.data ?? []) as BusinessHourRow[];
      const requestedDeliveryType = orderPayload.delivery_type === "pickup" ? "pickup" : "delivery";

      if (requestedDeliveryType === "delivery" && !settings.accepts_delivery) {
        return json({ error: "No momento estamos aceitando pedidos apenas para Retirada no balcão." }, 409);
      }
      if (requestedDeliveryType === "pickup" && !settings.accepts_pickup) {
        return json({ error: "A opção de retirada no balcão está temporariamente indisponível." }, 409);
      }

      const schedule = evaluateBusinessHours(hours, tz, requestedDeliveryType);
      if (!schedule.withinHours) {
        if (requestedDeliveryType === "delivery") {
          const pickupEval = evaluateBusinessHours(hours, tz, "pickup");
          if (settings.accepts_pickup && pickupEval.withinHours) {
            const windowTxt =
              schedule.openStr && schedule.closeStr
                ? `O delivery funciona das ${schedule.openStr} às ${schedule.closeStr}. `
                : "";
            return json(
              {
                error: `${windowTxt}No momento estamos aceitando pedidos apenas para Retirada no balcão.`,
              },
              409
            );
          }
        }
        return json({ error: schedule.reason ?? "A lanchonete está fora do horário de funcionamento." }, 409);
      }

      const headerKey = req.headers.get("idempotency-key");
      if (headerKey && !orderPayload.idempotency_key) orderPayload.idempotency_key = headerKey;
      const { data: result, error } = await db.rpc("create_order", { p_order: orderPayload });
      if (error) {
        const clientError = ["22023", "22P02", "P0001"].includes(error.code ?? "");
        if (!clientError) console.error("create_order RPC error:", error);
        return json(
          { error: clientError ? error.message : "Erro interno ao registrar o pedido. Tente novamente." },
          clientError ? 400 : 500
        );
      }

      const { data: order, error: orderError } = await db.from("orders")
        .select("id,order_number,status,customer_name,customer_phone,delivery_type,delivery_address,address_complement,neighborhood,reference_point,payment_method,change_for,customer_notes,subtotal,delivery_fee,total")
        .eq("id", result.order_id).single();
      if (orderError) throw orderError;

      const { data: items, error: itemsError } = await db.from("order_items")
        .select("id,product_name,variant_name,quantity,line_total,item_notes").eq("order_id", result.order_id);
      if (itemsError) throw itemsError;

      const itemIds = (items ?? []).map(i => i.id);
      const { data: orderAddons, error: addonsError } = itemIds.length
        ? await db.from("order_item_addons").select("order_item_id,addon_name,quantity,total_price").in("order_item_id", itemIds)
        : { data: [], error: null };
      if (addonsError) throw addonsError;

      const itemsWithAddons = (items ?? []).map(item => ({
        ...item,
        addons: (orderAddons ?? []).filter(a => a.order_item_id === item.id),
      }));

      const message = buildWhatsAppMessage(order, itemsWithAddons);
      const phone = normalizeBrazilWhatsappPhone(settings.whatsapp_phone);

      let finalStatus = result.status ?? order.status ?? "pending_confirmation";
      let dispatchMode: "group_direct" | "whatsapp_redirect" = "whatsapp_redirect";
      let kitchenDispatched = false;

      if (kitchenRt.directGroupEnabled && kitchenRt.kitchenGroupJid) {
        dispatchMode = "group_direct";
        const kitchenTicket = buildKitchenGroupTicket(order, itemsWithAddons);
        const { data: claim, error: claimErr } = await db.rpc("confirm_order_and_claim_kitchen", {
          p_order_id: order.id,
          p_destination_phone: kitchenRt.kitchenGroupJid,
          p_kitchen_message: kitchenTicket,
          p_changed_by: "Cardápio Online",
        });

        if (claimErr) {
          console.error("confirm_order_and_claim_kitchen failed:", claimErr);
        } else if (claim?.claimed && claim?.notification_id) {
          const sendRes = await sendEvolutionGroupText(kitchenRt, kitchenRt.kitchenGroupJid, kitchenTicket);
          kitchenDispatched = sendRes.ok;
          finalStatus = claim.order_status ?? "confirmed";

          await db
            .from("kitchen_notifications")
            .update({
              status: sendRes.ok ? "sent" : "failed",
              provider_message_id: sendRes.providerMessageId,
              sent_at: sendRes.ok ? new Date().toISOString() : null,
              last_error: sendRes.error,
            })
            .eq("id", claim.notification_id);
        } else if (claim?.already_notified) {
          finalStatus = claim.order_status ?? "confirmed";
          kitchenDispatched = claim.notification_status === "sent";
        }
      }

      // Dispara notificação automática Etapa 1 ("Pedido recebido") ao WhatsApp individual do cliente
      // somente quando o pedido entrou efetivamente na fila da cozinha (status = confirmed)
      if (finalStatus === "confirmed") {
        await processOrderCustomerNotifications(
          db,
          (destPhone, text) => sendEvolutionCustomerText(kitchenRt, destPhone, text),
          {
            orderId: order.id,
            limit: 2,
            workerId: "martins-api-catalog-order",
          }
        ).catch((notifErr) => {
          console.error("martins-api customer notification dispatch error:", notifErr);
        });
      }

      const whatsappUrl = phone
        ? dispatchMode === "group_direct" && kitchenDispatched
          ? `https://wa.me/${phone}?text=${encodeURIComponent(buildOptionalCustomerWhatsappMessage(order))}`
          : `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
        : null;

      return json({
        ...result,
        status: finalStatus,
        dispatch_mode: dispatchMode,
        kitchen_dispatched: kitchenDispatched,
        kitchen_group_name: dispatchMode === "group_direct" ? kitchenRt.kitchenGroupName : null,
        dispatch_warning:
          dispatchMode === "group_direct" && !kitchenDispatched
            ? "Seu pedido foi salvo na lanchonete, mas houve uma instabilidade no aviso automático da cozinha."
            : null,
        pix_key: order.payment_method === "pix" && kitchenRt.pixKey ? kitchenRt.pixKey : null,
        pix_key_type: order.payment_method === "pix" && kitchenRt.pixKey ? kitchenRt.pixKeyType : null,
        whatsapp_message: message,
        whatsapp_url: whatsappUrl,
      });
    }
    return json({ error: "Rota não encontrada." }, 404);
  } catch (error) {
    console.error("martins-api error:", error);
    return json({ error: "Erro interno ao processar a solicitação." }, 500);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: buildCorsHeaders(req) });
  }
  const res = await handleApiRequest(req);
  return applyCorsAndSecurityHeaders(req, res);
});
