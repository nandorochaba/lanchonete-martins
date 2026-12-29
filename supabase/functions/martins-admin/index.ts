import { createClient } from "npm:@supabase/supabase-js@2";
import {
  mergeNotificationSettings,
  processOrderCustomerNotifications,
  validateAndSanitizeNotificationSettings,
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
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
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

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
if (!supabaseUrl || !serviceKey) {
  throw new Error("Missing Supabase server environment variables.");
}

const db = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type AdminRole = "owner" | "manager" | "attendant" | "kitchen";
type WhatsAppChannelKey = "attendance" | "kitchen";
type OrderStatus =
  | "pending_confirmation"
  | "confirmed"
  | "preparing"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

interface AdminActor {
  userId: string;
  name: string;
  email: string;
  role: AdminRole;
}

const VALID_ROLES: AdminRole[] = ["owner", "manager", "attendant", "kitchen"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_INSTANCE_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const SAFE_IMAGE_PATH_RE = /^(products|categories|brand)\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|avif)$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HM_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_confirmation: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery", "delivered", "cancelled"],
  out_for_delivery: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

const ROLE_ALLOWED_TRANSITIONS: Record<AdminRole, Partial<Record<OrderStatus, OrderStatus[]>>> = {
  owner: ALLOWED_TRANSITIONS,
  manager: ALLOWED_TRANSITIONS,
  attendant: {
    pending_confirmation: ["confirmed", "cancelled"],
    confirmed: ["preparing", "cancelled"],
    preparing: ["ready"],
    ready: ["out_for_delivery", "delivered"],
    out_for_delivery: ["delivered"],
  },
  kitchen: {
    confirmed: ["preparing"],
    preparing: ["ready"],
    ready: ["out_for_delivery", "delivered"],
  },
};

async function timingSafeEqualSecret(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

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

function sanitizeTicketField(raw: unknown, maxLen = 180): string {
  return String(raw ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[*_~`]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, maxLen);
}

function sanitizeImagePath(raw: unknown): { valid: boolean; value: string | null } {
  if (raw === null || raw === undefined) return { valid: true, value: null };
  const s = String(raw).trim();
  if (!s) return { valid: true, value: null };
  if (s.includes("..") || s.length > 300) return { valid: false, value: null };
  if (SAFE_IMAGE_PATH_RE.test(s)) return { valid: true, value: s };
  try {
    const u = new URL(s);
    const ownHost = new URL(supabaseUrl).hostname.toLowerCase();
    if (
      u.protocol === "https:" &&
      u.hostname.toLowerCase() === ownHost &&
      u.pathname.startsWith("/storage/v1/object/public/product-images/")
    ) {
      return { valid: true, value: s };
    }
  } catch {
    // ignore
  }
  return { valid: false, value: null };
}

async function readJsonBody(
  req: Request,
  maxBytes = 65_536
): Promise<{ ok: true; body: Record<string, any> } | { ok: false; response: Response }> {
  const contentLen = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLen) && contentLen > maxBytes) {
    return { ok: false, response: json({ error: "Requisição excede o limite permitido." }, 413) };
  }
  const raw = await req.text();
  if (raw.length > maxBytes) {
    return { ok: false, response: json({ error: "Requisição excede o limite permitido." }, 413) };
  }
  if (!raw.trim()) {
    return { ok: true, body: {} };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, response: json({ error: "Corpo JSON inválido." }, 400) };
    }
    return { ok: true, body: parsed as Record<string, any> };
  } catch {
    return { ok: false, response: json({ error: "JSON inválido." }, 400) };
  }
}

async function enforceAdminRateLimit(
  bucketKey: string,
  maxHits: number,
  windowSeconds: number,
  message = "Muitas solicitações seguidas. Aguarde alguns instantes e tente novamente."
): Promise<Response | null> {
  const { data, error } = await db.rpc("check_api_rate_limit", {
    p_bucket_key: bucketKey,
    p_max_hits: maxHits,
    p_window_seconds: windowSeconds,
  });
  if (error || !data) {
    console.error("Admin rate limit RPC failed:", error);
    return null;
  }
  if (data.allowed === false) {
    const retry = String(data.retry_after ?? windowSeconds);
    return json({ error: message }, 429, { "Retry-After": retry });
  }
  return null;
}

const WEEKDAY_NAMES: Record<number, string> = {
  0: "Domingo",
  1: "Segunda-feira",
  2: "Terça-feira",
  3: "Quarta-feira",
  4: "Quinta-feira",
  5: "Sexta-feira",
  6: "Sábado",
};

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function publicImage(path: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return db.storage.from("product-images").getPublicUrl(path).data.publicUrl;
}

function maskPixKey(raw: string | null | undefined): string {
  if (!raw) return "Não configurada";
  const s = raw.trim();
  if (s.length <= 4) return "••••";
  return `••••••${s.slice(-4)}`;
}

function normalizePhone(raw: string | null | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

function formatMoneyBR(v: unknown): string {
  return Number(v ?? 0).toFixed(2).replace(".", ",");
}

function extractPhoneFromJid(jid: string | null | undefined): string | null {
  if (!jid) return null;
  const before = String(jid).split("@")[0].split(":")[0].replace(/\D/g, "");
  return before.length >= 10 ? before : null;
}

async function requireAdmin(
  req: Request,
  allowedRoles: AdminRole[]
): Promise<{ actor?: AdminActor; error?: Response }> {
  const authHeader = req.headers.get("authorization") ?? "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) {
    return { error: json({ error: "Faça login novamente para acessar o painel." }, 401) };
  }

  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data?.user) {
    return { error: json({ error: "Sua sessão expirou. Entre novamente." }, 401) };
  }

  const user = data.user;
  if (user.banned_until && new Date(user.banned_until).getTime() > Date.now()) {
    return { error: json({ error: "Este acesso foi desativado." }, 403) };
  }

  const { data: profile, error: profErr } = await db
    .from("admin_profiles")
    .select("id,name,role,is_active")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (profErr || !profile || !profile.is_active) {
    return { error: json({ error: "Este acesso foi desativado ou não está ativo no painel." }, 403) };
  }

  const effectiveRole = String(profile.role ?? "").trim() as AdminRole;
  if (!VALID_ROLES.includes(effectiveRole)) {
    return {
      error: json(
        { error: "Esta conta ainda não tem permissão para acessar o painel administrativo." },
        403
      ),
    };
  }

  if (!allowedRoles.includes(effectiveRole)) {
    return {
      error: json(
        { error: "Seu perfil de acesso não tem permissão para realizar esta ação." },
        403
      ),
    };
  }

  const name =
    String(profile.name ?? "").trim() ||
    String(user.app_metadata?.display_name ?? "").trim() ||
    user.email?.split("@")[0] ||
    "Administrador";

  return {
    actor: {
      userId: user.id,
      name,
      email: user.email ?? "",
      role: effectiveRole,
    },
  };
}

async function writeAudit(
  actor: AdminActor,
  category: string,
  action: string,
  targetEntity: string,
  targetId: string,
  beforeValue?: string | null,
  afterValue?: string | null
) {
  await db.from("audit_logs").insert({
    actor_name: actor.name,
    actor_role: actor.role,
    category,
    action,
    target_entity: targetEntity,
    target_id: targetId,
    before_value: beforeValue ?? null,
    after_value: afterValue ?? null,
  });
}

// ============================================================================
// Evolution Go Dual Instance Helper (Atendimento + Cozinha)
// ============================================================================
interface EvolutionChannelRuntime {
  channel: WhatsAppChannelKey;
  apiUrl: string;
  instanceName: string;
  instanceId: string;
  instanceToken: string;
  globalApiKey: string;
  webhookUrl: string | null;
  configuredPhone: string;
}

async function loadEvolutionChannelRuntime(
  channel: WhatsAppChannelKey
): Promise<EvolutionChannelRuntime> {
  const { data: priv } = await db
    .from("restaurant_private_settings")
    .select("assistant_config")
    .eq("id", 1)
    .maybeSingle();

  const cfg = (priv?.assistant_config ?? {}) as Record<string, unknown>;
  const rawApiUrl =
    Deno.env.get("EVOLUTION_API_URL")?.trim() ||
    (typeof cfg.evolution_api_url === "string" ? cfg.evolution_api_url.trim() : "") ||
    "";
  const apiUrl = sanitizeEvolutionApiUrl(rawApiUrl);
  const globalApiKey =
    Deno.env.get("EVOLUTION_GLOBAL_API_KEY")?.trim() ||
    (typeof cfg.evolution_global_api_key === "string" ? cfg.evolution_global_api_key.trim() : "");

  if (channel === "attendance") {
    const webhookSecret =
      Deno.env.get("EVOLUTION_WEBHOOK_SECRET")?.trim() ||
      (typeof cfg.webhook_secret === "string" ? cfg.webhook_secret.trim() : "");
    const baseWebhook = `${supabaseUrl}/functions/v1/martins-assistant/webhook`;
    const webhookUrl = webhookSecret
      ? `${baseWebhook}?secret=${encodeURIComponent(webhookSecret)}`
      : baseWebhook;

    const rawInstanceId =
      Deno.env.get("EVOLUTION_INSTANCE_ID")?.trim() ||
      (typeof cfg.evolution_instance_id === "string" ? cfg.evolution_instance_id.trim() : "") ||
      "";
    const instanceId = SAFE_INSTANCE_ID_RE.test(rawInstanceId) ? rawInstanceId : "";

    return {
      channel,
      apiUrl,
      instanceName:
        Deno.env.get("EVOLUTION_INSTANCE_NAME")?.trim() ||
        (typeof cfg.evolution_instance_name === "string" ? cfg.evolution_instance_name.trim() : "") ||
        "",
      instanceId,
      instanceToken:
        Deno.env.get("EVOLUTION_INSTANCE_TOKEN")?.trim() ||
        (typeof cfg.evolution_instance_token === "string" ? cfg.evolution_instance_token.trim() : ""),
      globalApiKey,
      webhookUrl,
      configuredPhone: "",
    };
  }

  const rawKitchenId =
    Deno.env.get("EVOLUTION_KITCHEN_INSTANCE_ID")?.trim() ||
    (typeof cfg.kitchen_instance_id === "string" ? cfg.kitchen_instance_id.trim() : "") ||
    "";
  const kitchenInstanceId = SAFE_INSTANCE_ID_RE.test(rawKitchenId) ? rawKitchenId : "";

  return {
    channel: "kitchen",
    apiUrl,
    instanceName:
      Deno.env.get("EVOLUTION_KITCHEN_INSTANCE_NAME")?.trim() ||
      (typeof cfg.kitchen_instance_name === "string" ? cfg.kitchen_instance_name.trim() : "") ||
      "",
    instanceId: kitchenInstanceId,
    instanceToken:
      Deno.env.get("EVOLUTION_KITCHEN_INSTANCE_TOKEN")?.trim() ||
      (typeof cfg.kitchen_instance_token === "string" ? cfg.kitchen_instance_token.trim() : ""),
    globalApiKey,
    webhookUrl: null,
    configuredPhone: normalizePhone(
      Deno.env.get("KITCHEN_WHATSAPP_PHONE")?.trim() ||
        (typeof cfg.kitchen_whatsapp_phone === "string" ? cfg.kitchen_whatsapp_phone.trim() : "") ||
        ""
    ),
  };
}

async function evoFetch(
  apiUrl: string,
  path: string,
  apiKey: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; data: any; error: string | null; isTimeout?: boolean }> {
  const safeBase = sanitizeEvolutionApiUrl(apiUrl);
  if (!safeBase || !path.startsWith("/")) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "Serviço de WhatsApp indisponível no momento.",
      isTimeout: false,
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);
  try {
    const res = await fetch(`${safeBase}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        apikey: apiKey,
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      redirect: "error",
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: any = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text.slice(0, 200) };
    }
    if (!res.ok) {
      console.error("Evolution API error:", { path, status: res.status, snippet: text.slice(0, 200) });
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: `Não foi possível comunicar com o WhatsApp (${res.status}).`,
        isTimeout: res.status === 408 || res.status === 504,
      };
    }
    return { ok: true, status: res.status, data: parsed?.data ?? parsed, error: null, isTimeout: false };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    console.error("Evolution API fetch exception:", { path, err: err instanceof Error ? err.message : String(err) });
    return {
      ok: false,
      status: 0,
      data: null,
      error: isAbort
        ? "Tempo limite excedido na comunicação com o WhatsApp."
        : "Falha temporária de comunicação com o WhatsApp.",
      isTimeout: isAbort,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveInstanceToken(rt: EvolutionChannelRuntime): Promise<string> {
  if (rt.instanceToken) return rt.instanceToken;
  if (rt.globalApiKey && rt.apiUrl && rt.instanceId) {
    const info = await evoFetch(
      rt.apiUrl,
      `/instance/info/${encodeURIComponent(rt.instanceId)}`,
      rt.globalApiKey
    );
    if (info.ok && typeof info.data?.token === "string" && info.data.token.trim()) {
      return info.data.token.trim();
    }
  }
  return "";
}

function extractQrPayload(raw: any): {
  qrBase64: string | null;
  qrCode: string | null;
  pairingCode: string | null;
} {
  if (!raw || typeof raw !== "object") {
    return { qrBase64: null, qrCode: null, pairingCode: null };
  }
  const d = raw.data ?? raw;
  const rawImg =
    (typeof d.Qrcode === "string" && d.Qrcode.trim()) ||
    (typeof d.qrcode === "string" && d.qrcode.trim()) ||
    (typeof d.base64 === "string" && d.base64.trim()) ||
    null;

  let qrBase64: string | null = null;
  if (rawImg) {
    qrBase64 = rawImg.startsWith("data:image/")
      ? rawImg
      : rawImg.length > 120 && /^[A-Za-z0-9+/=]+$/.test(rawImg)
        ? `data:image/png;base64,${rawImg}`
        : null;
  }

  const qrCode =
    (typeof d.Code === "string" && d.Code.trim()) ||
    (typeof d.code === "string" && d.code.trim()) ||
    (!qrBase64 && rawImg ? rawImg : null);

  const pairingCode =
    (typeof d.pairingCode === "string" && d.pairingCode.trim()) ||
    (typeof d.PairingCode === "string" && d.PairingCode.trim()) ||
    null;

  return { qrBase64, qrCode, pairingCode };
}

function isInstanceActuallyConnected(statusData: any, infoData?: any): boolean {
  if (statusData && typeof statusData === "object") {
    if (typeof statusData.LoggedIn === "boolean") return statusData.LoggedIn;
    if (typeof statusData.loggedIn === "boolean") return statusData.loggedIn;
  }
  if (infoData && typeof infoData === "object" && typeof infoData.connected === "boolean") {
    return infoData.connected;
  }
  return false;
}

async function syncConnectedKitchenPhone(connectedPhone: string) {
  const normalized = normalizePhone(connectedPhone);
  if (!normalized) return;
  try {
    await db.rpc("merge_assistant_config", {
      p_patch: { kitchen_whatsapp_phone: normalized },
    });
  } catch {
    // Sincronização auxiliar silenciosa
  }
}

async function fetchChannelStatus(channel: WhatsAppChannelKey) {
  const rt = await loadEvolutionChannelRuntime(channel);
  const token = await resolveInstanceToken(rt);
  const checkedAt = new Date().toISOString();

  if (!rt.apiUrl) {
    return {
      channel,
      instanceName: rt.instanceName || (channel === "attendance" ? "atendimento" : "cozinha"),
      instanceId: rt.instanceId || null,
      connected: false,
      loggedIn: false,
      connectedPhone: null,
      tokenConfigured: Boolean(token),
      webhookProtected: channel === "attendance" ? Boolean(rt.webhookUrl?.includes("?secret=")) : false,
      aiIsolated: channel === "kitchen",
      checkedAt,
      error: "Serviço de WhatsApp temporariamente indisponível. Tente novamente em instantes.",
    };
  }

  if (!token) {
    return {
      channel,
      instanceName: rt.instanceName || (channel === "attendance" ? "atendimento" : "cozinha"),
      instanceId: rt.instanceId || null,
      connected: false,
      loggedIn: false,
      connectedPhone: null,
      tokenConfigured: false,
      webhookProtected: channel === "attendance" ? Boolean(rt.webhookUrl?.includes("?secret=")) : false,
      aiIsolated: channel === "kitchen",
      checkedAt,
      error:
        channel === "kitchen"
          ? "A conexão do WhatsApp da Cozinha ainda precisa ser finalizada na configuração da lanchonete."
          : "A conexão do WhatsApp de Atendimento ainda precisa ser finalizada na configuração da lanchonete.",
    };
  }

  const [statusRes, infoRes] = await Promise.all([
    evoFetch(rt.apiUrl, "/instance/status", token, { timeoutMs: 8_000 }),
    rt.globalApiKey && rt.instanceId
      ? evoFetch(rt.apiUrl, `/instance/info/${encodeURIComponent(rt.instanceId)}`, rt.globalApiKey, {
          timeoutMs: 6_000,
        })
      : Promise.resolve(null),
  ]);

  if (!statusRes.ok) {
    return {
      channel,
      instanceName: rt.instanceName || (channel === "attendance" ? "atendimento" : "cozinha"),
      instanceId: rt.instanceId || null,
      connected: false,
      loggedIn: false,
      connectedPhone: null,
      tokenConfigured: true,
      webhookProtected: channel === "attendance" ? Boolean(rt.webhookUrl?.includes("?secret=")) : false,
      aiIsolated: channel === "kitchen",
      checkedAt,
      error: "Não foi possível comunicar com o serviço de WhatsApp agora. Tente atualizar em instantes.",
    };
  }

  const d = statusRes.data ?? {};
  const infoData = infoRes && infoRes.ok ? infoRes.data : null;
  const loggedIn = isInstanceActuallyConnected(d, infoData);
  const connected = loggedIn;

  let connectedPhone: string | null = null;
  if (loggedIn) {
    const liveJid =
      infoData?.jid || d.Jid || d.jid || d.Phone || d.phone || null;
    connectedPhone =
      extractPhoneFromJid(liveJid) ||
      (channel === "kitchen" && rt.configuredPhone ? rt.configuredPhone : null);
    if (channel === "kitchen" && connectedPhone && connectedPhone !== rt.configuredPhone) {
      await syncConnectedKitchenPhone(connectedPhone);
    }
  }

  return {
    channel,
    instanceName: String(d.Name || rt.instanceName || channel),
    instanceId: rt.instanceId || null,
    connected,
    loggedIn,
    connectedPhone,
    tokenConfigured: true,
    webhookProtected: channel === "attendance" ? Boolean(rt.webhookUrl?.includes("?secret=")) : false,
    aiIsolated: channel === "kitchen",
    checkedAt,
    error: null,
  };
}

async function handleChannelConnectAndQr(
  actor: AdminActor,
  channel: WhatsAppChannelKey
) {
  const rt = await loadEvolutionChannelRuntime(channel);
  const token = await resolveInstanceToken(rt);

  if (!rt.apiUrl) {
    return json({ error: "Serviço de WhatsApp indisponível no momento." }, 400);
  }
  if (!token) {
    return json(
      {
        error:
          channel === "kitchen"
            ? "O QR Code do WhatsApp da Cozinha ainda precisa ser liberado na configuração da lanchonete."
            : "O QR Code do WhatsApp de Atendimento ainda precisa ser liberado na configuração da lanchonete.",
      },
      400
    );
  }

  const preStatus = await evoFetch(rt.apiUrl, "/instance/status", token, { timeoutMs: 8_000 });
  if (!preStatus.ok) {
    return json(
      {
        error: "Não foi possível comunicar com o serviço de WhatsApp agora. Tente novamente em instantes.",
      },
      502
    );
  }

  if (isInstanceActuallyConnected(preStatus.data)) {
    return json({
      ok: true,
      channel,
      connected: true,
      loggedIn: true,
      qrBase64: null,
      qrCode: null,
      pairingCode: null,
      message: "Este WhatsApp já está conectado. Desconecte primeiro se quiser trocar de celular.",
    });
  }

  const prevQrRes = await evoFetch(rt.apiUrl, "/instance/qr", token, { timeoutMs: 6_000 });
  const prevCode = prevQrRes.ok ? extractQrPayload(prevQrRes.data).qrCode : null;

  const connectBody =
    channel === "attendance"
      ? rt.webhookUrl
        ? { webhookUrl: rt.webhookUrl, subscribe: ["MESSAGE", "SEND_MESSAGE"], immediate: true }
        : { subscribe: ["MESSAGE", "SEND_MESSAGE"], immediate: true }
      : { webhookUrl: "", subscribe: [], immediate: true };

  const connRes = await evoFetch(rt.apiUrl, "/instance/connect", token, {
    method: "POST",
    body: connectBody,
    timeoutMs: 12_000,
  });

  let qrPayload = extractQrPayload(connRes.data);
  if (!qrPayload.qrBase64) {
    await new Promise((r) => setTimeout(r, 900));
    const qrRes = await evoFetch(rt.apiUrl, "/instance/qr", token, { timeoutMs: 10_000 });
    if (qrRes.ok) {
      qrPayload = extractQrPayload(qrRes.data);
    }
  }

  if (!qrPayload.qrBase64 || (prevCode && qrPayload.qrCode && qrPayload.qrCode === prevCode)) {
    await evoFetch(rt.apiUrl, "/instance/disconnect", token, { method: "POST", timeoutMs: 8_000 });
    await new Promise((r) => setTimeout(r, 600));
    await evoFetch(rt.apiUrl, "/instance/connect", token, {
      method: "POST",
      body: connectBody,
      timeoutMs: 12_000,
    });
    await new Promise((r) => setTimeout(r, 1300));
    const freshQrRes = await evoFetch(rt.apiUrl, "/instance/qr", token, { timeoutMs: 10_000 });
    if (freshQrRes.ok) {
      qrPayload = extractQrPayload(freshQrRes.data);
    }
  }

  await writeAudit(
    actor,
    "assistant",
    `Solicitou QR Code do WhatsApp (${channel === "attendance" ? "Atendimento" : "Cozinha"})`,
    "WhatsApp",
    channel === "attendance" ? "Atendimento" : "Cozinha",
    null,
    qrPayload.qrBase64 || qrPayload.qrCode ? "QR Code exibido" : "Falha ao gerar QR Code"
  );

  if (!qrPayload.qrBase64 && !qrPayload.qrCode) {
    return json(
      {
        error: "Não foi possível gerar o QR Code agora. Tente clicar em Conectar novamente em alguns segundos.",
      },
      502
    );
  }

  return json({
    ok: true,
    channel,
    connected: false,
    loggedIn: false,
    ...qrPayload,
    message: "Escaneie o QR Code com o WhatsApp do celular.",
  });
}

async function handleChannelPollQr(channel: WhatsAppChannelKey) {
  const rt = await loadEvolutionChannelRuntime(channel);
  const token = await resolveInstanceToken(rt);
  if (!rt.apiUrl || !token) {
    return json({ error: "Conexão ainda não liberada para leitura de QR Code." }, 400);
  }

  const st = await evoFetch(rt.apiUrl, "/instance/status", token, { timeoutMs: 8_000 });
  if (st.ok && isInstanceActuallyConnected(st.data)) {
    if (channel === "kitchen" && rt.globalApiKey && rt.instanceId) {
      const infoRes = await evoFetch(
        rt.apiUrl,
        `/instance/info/${encodeURIComponent(rt.instanceId)}`,
        rt.globalApiKey,
        {
          timeoutMs: 6_000,
        }
      );
      const phone = infoRes.ok ? extractPhoneFromJid(infoRes.data?.jid) : null;
      if (phone) await syncConnectedKitchenPhone(phone);
    }
    return json({
      ok: true,
      channel,
      connected: true,
      loggedIn: true,
      qrBase64: null,
      qrCode: null,
      pairingCode: null,
    });
  }

  const qrRes = await evoFetch(rt.apiUrl, "/instance/qr", token, { timeoutMs: 10_000 });
  const qrPayload = qrRes.ok
    ? extractQrPayload(qrRes.data)
    : { qrBase64: null, qrCode: null, pairingCode: null };

  return json({
    ok: true,
    channel,
    connected: false,
    loggedIn: false,
    ...qrPayload,
    error: qrRes.ok ? null : "Aguardando atualização do QR Code...",
  });
}

async function handleChannelDisconnect(
  actor: AdminActor,
  channel: WhatsAppChannelKey
) {
  const rt = await loadEvolutionChannelRuntime(channel);
  const token = await resolveInstanceToken(rt);
  if (!rt.apiUrl || !token) {
    return json({ error: "Conexão não encontrada." }, 400);
  }

  let res = await evoFetch(rt.apiUrl, "/instance/logout", token, { method: "DELETE", timeoutMs: 10_000 });
  if (!res.ok) {
    const discRes = await evoFetch(rt.apiUrl, "/instance/disconnect", token, {
      method: "POST",
      timeoutMs: 10_000,
    });
    if (discRes.ok) res = discRes;
  }

  const verify = await evoFetch(rt.apiUrl, "/instance/status", token, { timeoutMs: 6_000 });
  const stillLoggedIn = verify.ok && isInstanceActuallyConnected(verify.data);

  await writeAudit(
    actor,
    "assistant",
    `Desconectou WhatsApp (${channel === "attendance" ? "Atendimento" : "Cozinha"})`,
    "WhatsApp",
    channel === "attendance" ? "Atendimento" : "Cozinha",
    "Conectado",
    !stillLoggedIn ? "Desconectado" : "Erro ao desconectar"
  );

  if (stillLoggedIn && !res.ok) {
    return json({ ok: false, error: "Não foi possível desconectar agora. Tente novamente." }, 502);
  }

  return json({ ok: true, channel, connected: false, loggedIn: false });
}

async function loadKitchenDispatchConfig() {
  const { data: priv } = await db
    .from("restaurant_private_settings")
    .select("assistant_config")
    .eq("id", 1)
    .maybeSingle();
  const cfg = (priv?.assistant_config ?? {}) as Record<string, unknown>;
  const rawMode = String(
    Deno.env.get("KITCHEN_DISPATCH_MODE") ?? cfg.kitchen_dispatch_mode ?? ""
  )
    .trim()
    .toLowerCase();
  const groupJid =
    typeof cfg.kitchen_group_jid === "string" && /^[0-9-]{8,30}@g\.us$/i.test(cfg.kitchen_group_jid.trim())
      ? cfg.kitchen_group_jid.trim().toLowerCase()
      : null;
  const groupName =
    typeof cfg.kitchen_group_name === "string" && cfg.kitchen_group_name.trim()
      ? cfg.kitchen_group_name.trim()
      : null;
  const inviteUrl =
    typeof cfg.kitchen_group_invite_url === "string" &&
    /^https:\/\/chat\.whatsapp\.com\//i.test(cfg.kitchen_group_invite_url.trim())
      ? cfg.kitchen_group_invite_url.trim()
      : null;
  const kitchenPhone =
    normalizePhone(
      (typeof cfg.kitchen_whatsapp_phone === "string" ? cfg.kitchen_whatsapp_phone.trim() : "") ||
        Deno.env.get("KITCHEN_WHATSAPP_PHONE")?.trim() ||
        ""
    ) || null;
  const mode: "group" | "dual_whatsapp" =
    rawMode === "dual_whatsapp" || rawMode === "whatsapp" || rawMode === "dual"
      ? "dual_whatsapp"
      : rawMode === "group" || rawMode === "grupo"
        ? "group"
        : groupJid
          ? "group"
          : "dual_whatsapp";

  return { mode, groupJid, groupName, inviteUrl, kitchenPhone };
}

function normalizeWhatsAppGroupItem(raw: any): {
  jid: string;
  name: string;
  participantsCount: number;
} | null {
  if (!raw || typeof raw !== "object") return null;
  const jid = String(raw.JID ?? raw.jid ?? raw.id ?? raw.groupJid ?? "").trim().toLowerCase();
  if (!/^[0-9-]{8,30}@g\.us$/i.test(jid)) return null;
  const name = String(
    raw.Name ?? raw.name ?? raw.Subject ?? raw.subject ?? raw.Topic ?? ""
  ).trim();
  if (!name) return null;
  const participantsCount = Array.isArray(raw.Participants)
    ? raw.Participants.length
    : Array.isArray(raw.participants)
      ? raw.participants.length
      : Number(raw.size ?? raw.ParticipantCount ?? raw.participantsCount ?? 0) || 0;
  return { jid, name, participantsCount };
}

async function fetchAttendanceGroups() {
  const rt = await loadEvolutionChannelRuntime("attendance");
  const token = await resolveInstanceToken(rt);
  if (!rt.apiUrl || !token) {
    return json({
      ok: true,
      connected: false,
      groups: [],
      message: "WhatsApp de Atendimento ainda não configurado.",
    });
  }

  const st = await evoFetch(rt.apiUrl, "/instance/status", token, { timeoutMs: 6_000 });
  if (!st.ok || !isInstanceActuallyConnected(st.data)) {
    return json({
      ok: true,
      connected: false,
      groups: [],
      message: "Conecte o WhatsApp de Atendimento primeiro para carregar seus grupos.",
    });
  }

  let listRes = await evoFetch(rt.apiUrl, "/group/list", token, { timeoutMs: 14_000 });
  const extractRawArray = (payload: any): any[] => {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.groups)) return payload.groups;
    if (Array.isArray(payload?.Groups)) return payload.Groups;
    if (Array.isArray(payload?.data)) return payload.data;
    return [];
  };

  let rawGroups = listRes.ok ? extractRawArray(listRes.data) : [];
  if (rawGroups.length === 0) {
    const fallbackRes = await evoFetch(rt.apiUrl, "/group/myall", token, { timeoutMs: 14_000 });
    if (fallbackRes.ok) {
      const fbArr = extractRawArray(fallbackRes.data);
      if (fbArr.length > 0) {
        listRes = fallbackRes;
        rawGroups = fbArr;
      }
    }
  }

  if (!listRes.ok && rawGroups.length === 0) {
    return json(
      {
        ok: false,
        connected: true,
        groups: [],
        error: "Não foi possível carregar os grupos agora. Aguarde alguns segundos e tente novamente.",
      },
      502
    );
  }

  const dedup = new Map<string, { jid: string; name: string; participantsCount: number }>();
  for (const item of rawGroups) {
    const parsed = normalizeWhatsAppGroupItem(item);
    if (parsed && !dedup.has(parsed.jid)) {
      dedup.set(parsed.jid, parsed);
    }
  }

  const groups = Array.from(dedup.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })
  );

  return json({ ok: true, connected: true, groups });
}

function phonesMatchBrLoose(a: string, b: string): boolean {
  let da = String(a ?? "").replace(/\D/g, "");
  let dbStr = String(b ?? "").replace(/\D/g, "");
  if (!da || !dbStr) return false;
  if (da === dbStr) return true;
  if (da.length >= 12 && da.startsWith("55")) da = da.slice(2);
  if (dbStr.length >= 12 && dbStr.startsWith("55")) dbStr = dbStr.slice(2);
  if (da === dbStr) return true;
  if (da.length === 10 && dbStr.length === 11 && dbStr[2] === "9") {
    return da.slice(0, 2) === dbStr.slice(0, 2) && da.slice(-8) === dbStr.slice(-8);
  }
  if (dbStr.length === 10 && da.length === 11 && da[2] === "9") {
    return da.slice(0, 2) === dbStr.slice(0, 2) && da.slice(-8) === dbStr.slice(-8);
  }
  return false;
}

function extractGroupJidRecursive(payload: unknown, depth = 0): string | null {
  if (depth > 4 || payload === null || payload === undefined) return null;
  if (typeof payload === "string") {
    const trimmed = payload.trim().toLowerCase();
    return /^[0-9-]{8,30}@g\.us$/i.test(trimmed) ? trimmed : null;
  }
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const found = extractGroupJidRecursive(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const key of ["JID", "jid", "groupJid", "GroupJID", "id", "ID"]) {
      const val = obj[key];
      if (typeof val === "string") {
        const trimmed = val.trim().toLowerCase();
        if (/^[0-9-]{8,30}@g\.us$/i.test(trimmed)) return trimmed;
      }
    }
    for (const val of Object.values(obj)) {
      const found = extractGroupJidRecursive(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function extractInviteLink(payload: unknown, depth = 0): string | null {
  if (depth > 4 || payload === null || payload === undefined) return null;
  if (typeof payload === "string") {
    const s = payload.trim();
    if (/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{8,}/i.test(s)) return s;
    if (/^[A-Za-z0-9_-]{14,40}$/.test(s)) return `https://chat.whatsapp.com/${s}`;
    return null;
  }
  if (typeof payload === "object" && !Array.isArray(payload)) {
    const obj = payload as Record<string, unknown>;
    for (const key of ["link", "Link", "inviteLink", "InviteLink", "invite_link", "url", "URL", "code", "Code", "inviteCode"]) {
      const found = extractInviteLink(obj[key], depth + 1);
      if (found) return found;
    }
    for (const val of Object.values(obj)) {
      const found = extractInviteLink(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

async function createAttendanceKitchenGroup(
  actor: AdminActor,
  rawGroupName: unknown,
  rawParticipants: unknown
) {
  const groupName = String(rawGroupName ?? "").trim().slice(0, 80) || "Pedido dos clientes";
  const rawList: string[] = Array.isArray(rawParticipants)
    ? rawParticipants.map((p) => String(p ?? ""))
    : String(rawParticipants ?? "")
        .split(/[\n,;]+/)
        .map((s) => s.trim());

  const validParticipants = Array.from(
    new Set(
      rawList
        .map((p) => normalizePhone(p))
        .filter((d) => d.length >= 12 && d.length <= 15)
    )
  );

  if (validParticipants.length === 0) {
    return json(
      {
        error:
          "Informe pelo menos 1 número de WhatsApp com DDD (ex.: seu celular ou de alguém da cozinha) para iniciar o grupo.",
      },
      400
    );
  }
  if (validParticipants.length > 20) {
    return json(
      { error: "Informe no máximo 20 participantes para criar o grupo." },
      400
    );
  }

  const rt = await loadEvolutionChannelRuntime("attendance");
  const token = await resolveInstanceToken(rt);
  if (!rt.apiUrl || !token) {
    return json({ error: "WhatsApp de Atendimento ainda não está configurado." }, 400);
  }

  const [stRes, infoRes] = await Promise.all([
    evoFetch(rt.apiUrl, "/instance/status", token, { timeoutMs: 6_000 }),
    rt.globalApiKey && rt.instanceId
      ? evoFetch(rt.apiUrl, `/instance/info/${encodeURIComponent(rt.instanceId)}`, rt.globalApiKey, {
          timeoutMs: 6_000,
        })
      : Promise.resolve(null),
  ]);

  if (!stRes.ok || !isInstanceActuallyConnected(stRes.data, infoRes?.ok ? infoRes.data : null)) {
    return json(
      { error: "Conecte o WhatsApp de Atendimento ao lado primeiro para criar o grupo." },
      400
    );
  }

  const connectedPhone = extractPhoneFromJid(
    (infoRes?.ok ? infoRes.data?.jid : null) || stRes.data?.Jid || stRes.data?.jid || null
  );

  const otherParticipants = connectedPhone
    ? validParticipants.filter((p) => !phonesMatchBrLoose(p, connectedPhone))
    : validParticipants;

  if (otherParticipants.length === 0) {
    return json(
      {
        error:
          "Informe um WhatsApp diferente do celular de Atendimento (ex.: seu número pessoal ou de um funcionário). O WhatsApp exige outro participante para criar o grupo.",
      },
      400
    );
  }

  const participantJids = otherParticipants.map((p) =>
    p.includes("@") ? p : `${p}@s.whatsapp.net`
  );

  const createRes = await evoFetch(rt.apiUrl, "/group/create", token, {
    method: "POST",
    body: {
      groupName,
      participants: participantJids,
    },
    timeoutMs: 25_000,
  });

  if (!createRes.ok) {
    console.error("Evolution /group/create failed:", {
      status: createRes.status,
      error: createRes.error,
      participants: participantJids,
    });
    const rawErr = String(createRes.error ?? "").toLowerCase();
    const friendly =
      rawErr.includes("participant") || rawErr.includes("403") || rawErr.includes("not-authorized")
        ? "Não foi possível adicionar o número informado ao grupo. Verifique se ele tem WhatsApp ativo e permite ser adicionado a grupos."
        : rawErr.includes("abort") || rawErr.includes("timeout")
          ? "O WhatsApp demorou para responder à criação do grupo. Aguarde alguns segundos e tente novamente."
          : "Não foi possível criar o grupo no WhatsApp agora. Confira o número informado e tente novamente.";
    return json({ error: friendly }, 502);
  }

  let groupJid = extractGroupJidRecursive(createRes.data);
  if (!groupJid) {
    const listRes = await evoFetch(rt.apiUrl, "/group/list", token, { timeoutMs: 10_000 });
    const rawGroups = Array.isArray(listRes.data)
      ? listRes.data
      : Array.isArray(listRes.data?.groups)
        ? listRes.data.groups
        : Array.isArray(listRes.data?.Groups)
          ? listRes.data.Groups
          : [];
    const matched = rawGroups
      .map((item: any) => normalizeWhatsAppGroupItem(item))
      .find((g: any) => g && g.name.toLowerCase() === groupName.toLowerCase());
    if (matched) groupJid = matched.jid;
  }

  if (!groupJid) {
    return json(
      {
        error:
          "O grupo foi solicitado, mas não retornou o identificador. Clique em 'Já tenho um grupo' para selecioná-lo.",
      },
      502
    );
  }

  await evoFetch(rt.apiUrl, "/group/description", token, {
    method: "POST",
    body: {
      groupJid,
      description: "Pedidos confirmados dos clientes — Lanchonete Martins",
    },
    timeoutMs: 8_000,
  }).catch(() => {});

  const inviteRes = await evoFetch(rt.apiUrl, "/group/invitelink", token, {
    method: "POST",
    body: { groupJid, reset: false },
    timeoutMs: 8_000,
  }).catch(() => ({ ok: false, data: null }));
  const inviteUrl = inviteRes.ok ? extractInviteLink(inviteRes.data) : null;

  await sendEvolutionText(
    groupJid,
    [
      "🍔 *Grupo da Cozinha ativado — Lanchonete Martins!*",
      "",
      "A partir de agora, todos os pedidos confirmados dos clientes chegarão automaticamente por aqui.",
    ].join("\n")
  ).catch(() => {});

  const prevKitchen = await loadKitchenDispatchConfig();
  const { error: updErr } = await db.rpc("merge_assistant_config", {
    p_patch: {
      kitchen_dispatch_mode: "group",
      kitchen_group_jid: groupJid,
      kitchen_group_name: groupName,
      kitchen_group_invite_url: inviteUrl,
    },
  });
  if (updErr) {
    console.error("merge_assistant_config failed on createAttendanceKitchenGroup:", updErr);
    return json({ error: "Não foi possível salvar a configuração do grupo da cozinha." }, 500);
  }

  await writeAudit(
    actor,
    "assistant",
    "Grupo da cozinha criado automaticamente",
    "WhatsApp Cozinha",
    groupName,
    String(prevKitchen.groupName ?? "Nenhum"),
    `${groupName} (${groupJid})`
  );

  const kitchenConfig = await loadKitchenDispatchConfig();
  return json({ ok: true, groupJid, groupName, inviteUrl, kitchen_config: kitchenConfig });
}

async function fetchKitchenGroupInviteLink(actor: AdminActor) {
  const kitchenConfig = await loadKitchenDispatchConfig();
  if (!kitchenConfig.groupJid) {
    return json({ error: "Crie ou vincule o grupo da cozinha primeiro." }, 400);
  }
  const rt = await loadEvolutionChannelRuntime("attendance");
  const token = await resolveInstanceToken(rt);
  if (!rt.apiUrl || !token) {
    return json({ error: "WhatsApp de Atendimento indisponível." }, 400);
  }

  const st = await evoFetch(rt.apiUrl, "/instance/status", token, { timeoutMs: 6_000 });
  if (!st.ok || !isInstanceActuallyConnected(st.data)) {
    return json(
      { error: "Conecte o WhatsApp de Atendimento para gerar o link de convite do grupo." },
      400
    );
  }

  const inviteRes = await evoFetch(rt.apiUrl, "/group/invitelink", token, {
    method: "POST",
    body: { groupJid: kitchenConfig.groupJid, reset: false },
    timeoutMs: 10_000,
  });

  const inviteUrl = inviteRes.ok ? extractInviteLink(inviteRes.data) : null;
  if (!inviteUrl) {
    return json(
      {
        error:
          "Não foi possível gerar o link de convite. Verifique se o WhatsApp de Atendimento é administrador do grupo.",
      },
      502
    );
  }

  const { error: invMergeErr } = await db.rpc("merge_assistant_config", {
    p_patch: { kitchen_group_invite_url: inviteUrl },
  });
  if (invMergeErr) {
    console.error("merge_assistant_config failed on invite link:", invMergeErr);
  }

  await writeAudit(
    actor,
    "assistant",
    "Link de convite do grupo da cozinha obtido",
    "WhatsApp Cozinha",
    kitchenConfig.groupName || kitchenConfig.groupJid,
    null,
    "Link atualizado"
  );

  const updated = await loadKitchenDispatchConfig();
  return json({ ok: true, inviteUrl, kitchen_config: updated });
}

async function sendEvolutionText(destinationPhone: string, text: string) {
  const rt = await loadEvolutionChannelRuntime("attendance");
  const token = await resolveInstanceToken(rt);
  const rawDest = String(destinationPhone ?? "").trim();
  const isGroupJid = /^[0-9-]{8,30}@g\.us$/i.test(rawDest);
  const number = isGroupJid ? rawDest.toLowerCase() : normalizePhone(rawDest);

  if (!rt.apiUrl || !token || !number) {
    return {
      ok: false,
      providerMessageId: null,
      error: "WhatsApp de atendimento indisponível.",
      isTimeout: false,
    };
  }

  const res = await evoFetch(rt.apiUrl, "/send/text", token, {
    method: "POST",
    body: { number, text },
    timeoutMs: 14_000,
  });
  if (!res.ok) {
    return {
      ok: false,
      providerMessageId: null,
      error: res.error,
      isTimeout: Boolean(res.isTimeout),
    };
  }
  const d = res.data ?? {};
  const providerMessageId =
    String(d?.Info?.ID ?? d?.ID ?? d?.id ?? d?.key?.id ?? "").trim() || null;
  return { ok: true, providerMessageId, error: null, isTimeout: false };
}

async function sendCustomerNotificationText(
  destinationPhone: string,
  text: string
): Promise<NotificationSendTransportResult> {
  const rawDest = String(destinationPhone ?? "").trim();
  // Regra inegociável: notificações de cliente NUNCA podem ser enviadas a grupos (@g.us)
  if (!rawDest || rawDest.toLowerCase().includes("@g.us")) {
    return {
      ok: false,
      providerMessageId: null,
      error: "Destino inválido para notificação individual de cliente.",
      isAmbiguousTimeout: false,
    };
  }
  const res = await sendEvolutionText(rawDest, text);
  return {
    ok: res.ok,
    providerMessageId: res.providerMessageId,
    error: res.error,
    isAmbiguousTimeout: Boolean(res.isTimeout),
  };
}

function buildKitchenTicketForAdmin(order: any, items: any[]): string {
  const normalizedWa = normalizePhone(order.customer_phone);
  const lines: string[] = [
    `🍳 *NOVO PEDIDO CONFIRMADO #${order.order_number}*`,
    `━━━━━━━━━━━━━━━━━━`,
    `*Cliente:* ${sanitizeTicketField(order.customer_name, 100)}`,
    `*Telefone:* ${sanitizeTicketField(order.customer_phone, 24)}`,
  ];
  if (normalizedWa) {
    lines.push(`*WhatsApp do cliente:* https://wa.me/${normalizedWa}`);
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

async function dispatchOrderToKitchenIfNeeded(orderId: string, changedBy: string): Promise<boolean> {
  try {
    const kitchenConfig = await loadKitchenDispatchConfig();
    const destination =
      kitchenConfig.mode === "group"
        ? kitchenConfig.groupJid || kitchenConfig.kitchenPhone
        : kitchenConfig.kitchenPhone || kitchenConfig.groupJid;
    if (!destination) return false;

    const { data: order } = await db
      .from("orders")
      .select("id,order_number,customer_name,customer_phone,delivery_type,delivery_address,address_complement,neighborhood,reference_point,payment_method,change_for,customer_notes,subtotal,delivery_fee,total")
      .eq("id", orderId)
      .maybeSingle();
    if (!order) return false;

    const { data: items } = await db
      .from("order_items")
      .select("id,product_name,variant_name,quantity,line_total,item_notes")
      .eq("order_id", order.id);
    const itemIds = (items ?? []).map((i: any) => i.id);
    const { data: itemAddons } = itemIds.length
      ? await db
          .from("order_item_addons")
          .select("order_item_id,addon_name,quantity,total_price")
          .in("order_item_id", itemIds)
      : { data: [] as any[] };

    const itemsWithAddons = (items ?? []).map((it: any) => ({
      ...it,
      addons: (itemAddons ?? []).filter((a: any) => a.order_item_id === it.id),
    }));

    const ticket = buildKitchenTicketForAdmin(order, itemsWithAddons);
    const { data: claim, error: claimErr } = await db.rpc("confirm_order_and_claim_kitchen", {
      p_order_id: order.id,
      p_destination_phone: destination,
      p_kitchen_message: ticket,
      p_changed_by: changedBy,
    });
    if (claimErr) {
      console.error("Admin confirm_order_and_claim_kitchen failed:", claimErr);
      return false;
    }
    if (claim?.claimed && claim?.notification_id) {
      const sendRes = await sendEvolutionText(destination, ticket);
      await db
        .from("kitchen_notifications")
        .update({
          status: sendRes.ok ? "sent" : "failed",
          provider_message_id: sendRes.providerMessageId,
          sent_at: sendRes.ok ? new Date().toISOString() : null,
          last_error: sendRes.error,
        })
        .eq("id", claim.notification_id);
      return sendRes.ok;
    }
    return Boolean(claim?.already_notified && claim?.notification_status === "sent");
  } catch (err) {
    console.error("dispatchOrderToKitchenIfNeeded error:", err);
    return false;
  }
}

function buildSalesSeries90d(orders: any[]) {
  const tz = "America/Sao_Paulo";
  const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const buckets = new Map<string, { revenue: number; orders: number }>();

  for (const o of orders) {
    if (o.status === "cancelled") continue;
    const d = new Date(o.created_at);
    if (Number.isNaN(d.getTime())) continue;
    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
    const curr = buckets.get(dateKey) ?? { revenue: 0, orders: 0 };
    curr.revenue = roundMoney(curr.revenue + Number(o.total ?? 0));
    curr.orders += 1;
    buckets.set(dateKey, curr);
  }

  if (buckets.size === 0) return [];

  const series = [];
  for (let i = 89; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
    const parts = dateKey.split("-");
    const wdName = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
    }).format(d);
    const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const b = buckets.get(dateKey) ?? { revenue: 0, orders: 0 };
    series.push({
      dateKey,
      label: `${parts[2]}/${parts[1]}`,
      sublabel: weekdays[wdMap[wdName] ?? 0],
      revenue: b.revenue,
      orders: b.orders,
    });
  }
  return series;
}

async function handleBootstrap(actor: AdminActor) {
  const isOwnerOrManager = actor.role === "owner" || actor.role === "manager";
  const isKitchen = actor.role === "kitchen";
  const canWhatsApp = ["owner", "manager", "attendant"].includes(actor.role);
  const canFinance = isOwnerOrManager;
  const canTeam = isOwnerOrManager;
  const canInventory = isOwnerOrManager || isKitchen;
  const canInventoryMovements = isOwnerOrManager;
  const canAssistantFull = isOwnerOrManager;

  const ordersQuery = isKitchen
    ? db
        .from("orders")
        .select("*")
        .in("status", ["confirmed", "preparing", "ready", "out_for_delivery"])
        .order("created_at", { ascending: false })
        .limit(100)
    : db.from("orders").select("*").order("created_at", { ascending: false }).limit(250);

  const [
    settingsRes,
    privRes,
    hoursRes,
    catsRes,
    prodsRes,
    varsRes,
    groupsRes,
    groupItemsRes,
    addonsRes,
    ordersRes,
    convsRes,
    msgsRes,
    invItemsRes,
    invMovsRes,
    recipesRes,
    finTxRes,
    closingsRes,
    teamRes,
    auditRes,
  ] = await Promise.all([
    db.from("restaurant_public_settings").select("*").eq("id", 1).maybeSingle(),
    isOwnerOrManager
      ? db.from("restaurant_private_settings").select("pix_key,pix_key_type,assistant_config").eq("id", 1).maybeSingle()
      : db.from("restaurant_private_settings").select("pix_key_type").eq("id", 1).maybeSingle(),
    db.from("business_hours").select("*").order("weekday"),
    db.from("categories").select("*").order("display_order"),
    db.from("products").select("*").order("display_order"),
    db.from("product_variants").select("*").order("display_order"),
    db.from("product_addon_groups").select("*").order("display_order"),
    db.from("product_addon_group_items").select("*").order("display_order"),
    db.from("addons").select("*").order("display_order"),
    ordersQuery,
    canWhatsApp
      ? db.from("whatsapp_conversations").select("*").order("last_message_at", { ascending: false }).limit(100)
      : Promise.resolve({ data: [] as any[] }),
    canWhatsApp
      ? db.from("whatsapp_messages").select("*").order("created_at", { ascending: false }).limit(400)
      : Promise.resolve({ data: [] as any[] }),
    canInventory
      ? db.from("inventory_items").select("*").order("name")
      : Promise.resolve({ data: [] as any[] }),
    canInventoryMovements
      ? db.from("inventory_movements").select("*").order("created_at", { ascending: false }).limit(150)
      : Promise.resolve({ data: [] as any[] }),
    canInventoryMovements
      ? db.from("product_recipes").select("*")
      : Promise.resolve({ data: [] as any[] }),
    canFinance
      ? db.from("financial_transactions").select("*").order("entry_date", { ascending: false }).limit(200)
      : Promise.resolve({ data: [] as any[] }),
    canFinance
      ? db.from("daily_closings").select("*").order("closing_date", { ascending: false }).limit(60)
      : Promise.resolve({ data: [] as any[] }),
    canTeam
      ? db.from("admin_profiles").select("*").order("created_at", { ascending: true })
      : Promise.resolve({ data: [] as any[] }),
    canFinance
      ? db.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const rawOrders = ordersRes.data ?? [];
  const orderIds = rawOrders.map((o: any) => o.id).filter(Boolean);

  const [itemsRes, historyRes, kitchenNotifRes, customerNotifRes] = orderIds.length
    ? await Promise.all([
        db.from("order_items").select("*").in("order_id", orderIds),
        db
          .from("order_status_history")
          .select("*")
          .in("order_id", orderIds)
          .order("created_at", { ascending: true }),
        db.from("kitchen_notifications").select("order_id,status").in("order_id", orderIds),
        !isKitchen
          ? db
              .from("order_customer_notifications")
              .select(
                "id,order_id,order_number,event_type,delivery_type,target_status,status,skip_reason,attempt_count,max_attempts,next_retry_at,provider_message_id,provider_delivery_status,last_error,triggered_by,resend_count,last_resent_at,last_resent_by,sent_at,created_at,updated_at"
              )
              .in("order_id", orderIds)
              .order("created_at", { ascending: true })
          : Promise.resolve({ data: [] as any[], error: null }),
      ])
    : [
        { data: [] as any[] },
        { data: [] as any[] },
        { data: [] as any[] },
        { data: [] as any[], error: null },
      ];

  const rawItems = itemsRes.data ?? [];
  const itemIds = rawItems.map((it: any) => it.id).filter(Boolean);
  const itemAddonsRes = itemIds.length
    ? await db.from("order_item_addons").select("*").in("order_item_id", itemIds)
    : { data: [] as any[] };

  const rawItemAddons = itemAddonsRes.data ?? [];
  const rawHistory = historyRes.data ?? [];
  const kitchenStatusByOrder = new Map(
    (kitchenNotifRes.data ?? []).map((k: any) => [k.order_id, k.status])
  );

  const addonsByItemId = new Map<string, any[]>();
  for (const ad of rawItemAddons) {
    const arr = addonsByItemId.get(ad.order_item_id) ?? [];
    arr.push(ad);
    addonsByItemId.set(ad.order_item_id, arr);
  }
  const itemsByOrderId = new Map<string, any[]>();
  for (const it of rawItems) {
    const arr = itemsByOrderId.get(it.order_id) ?? [];
    arr.push(it);
    itemsByOrderId.set(it.order_id, arr);
  }
  const historyByOrderId = new Map<string, any[]>();
  for (const h of rawHistory) {
    const arr = historyByOrderId.get(h.order_id) ?? [];
    arr.push(h);
    historyByOrderId.set(h.order_id, arr);
  }
  const customerNotifsByOrderId = new Map<string, any[]>();
  for (const n of customerNotifRes?.data ?? []) {
    const arr = customerNotifsByOrderId.get(n.order_id) ?? [];
    arr.push({
      id: n.id,
      orderId: n.order_id,
      orderNumber: Number(n.order_number),
      eventType: n.event_type,
      deliveryType: n.delivery_type,
      targetStatus: n.target_status,
      status: n.status,
      skipReason: n.skip_reason ?? null,
      attemptCount: Number(n.attempt_count ?? 0),
      maxAttempts: Number(n.max_attempts ?? 5),
      nextRetryAt: n.next_retry_at ?? null,
      providerMessageId: n.provider_message_id ?? null,
      providerDeliveryStatus: n.provider_delivery_status ?? null,
      lastError: n.last_error ?? null,
      triggeredBy: n.triggered_by ?? "status_update",
      resendCount: Number(n.resend_count ?? 0),
      lastResentAt: n.last_resent_at ?? null,
      lastResentBy: n.last_resent_by ?? null,
      sentAt: n.sent_at ?? null,
      createdAt: n.created_at,
      updatedAt: n.updated_at,
    });
    customerNotifsByOrderId.set(n.order_id, arr);
  }

  const orders = rawOrders.map((o: any) => {
    const oItems = (itemsByOrderId.get(o.id) ?? []).map((it: any) => ({
      id: it.id,
      productId: it.product_id,
      variantId: it.variant_id,
      productName: it.product_name,
      variantName: it.variant_name,
      quantity: Number(it.quantity),
      unitPrice: Number(it.unit_price),
      lineTotal: Number(it.line_total),
      itemNotes: it.item_notes,
      addons: (addonsByItemId.get(it.id) ?? []).map((ad: any) => ({
        id: ad.id,
        addonId: ad.addon_id,
        addonName: ad.addon_name,
        quantity: Number(ad.quantity),
        unitPrice: Number(ad.unit_price),
        totalPrice: Number(ad.total_price),
      })),
    }));

    const oHistory = (historyByOrderId.get(o.id) ?? []).map((h: any) => ({
      id: h.id,
      orderId: h.order_id,
      oldStatus: h.old_status,
      newStatus: h.new_status,
      note: h.note,
      changedBy: h.changed_by || "sistema",
      createdAt: h.created_at,
    }));

    const isManual = String(o.idempotency_key ?? "").startsWith("manual-");
    const firstName = String(o.customer_name ?? "").trim().split(/\s+/)[0] || "Cliente";
    return {
      id: o.id,
      orderNumber: Number(o.order_number),
      idempotencyKey: isKitchen ? "" : o.idempotency_key,
      customerName: isKitchen ? firstName : o.customer_name,
      customerPhone: isKitchen ? "" : o.customer_phone,
      deliveryType: o.delivery_type,
      deliveryAddress: isKitchen ? "" : o.delivery_address,
      addressComplement: isKitchen ? null : o.address_complement,
      neighborhood: isKitchen ? null : o.neighborhood,
      referencePoint: isKitchen ? null : o.reference_point,
      paymentMethod: o.payment_method,
      paymentStatus:
        o.status === "delivered" ? "paid" : o.status === "cancelled" ? "refunded" : "pending",
      changeFor: isKitchen ? null : (o.change_for !== null ? Number(o.change_for) : null),
      customerNotes: o.customer_notes,
      subtotal: Number(o.subtotal),
      deliveryFee: Number(o.delivery_fee),
      discount: 0,
      total: Number(o.total),
      status: o.status,
      channel: isManual ? "manual" : "catalog",
      kitchenNotificationStatus: kitchenStatusByOrder.get(o.id) ?? null,
      notifications: isKitchen ? [] : (customerNotifsByOrderId.get(o.id) ?? []),
      items: oItems,
      history: oHistory,
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    };
  });

  const allMsgs = [...(msgsRes.data ?? [])].reverse();
  const orderNumById = new Map(orders.map((o: any) => [o.id, o.orderNumber]));
  const conversations = (convsRes.data ?? []).map((c: any) => {
    const cMsgs = allMsgs
      .filter((m: any) => m.conversation_id === c.id)
      .map((m: any) => ({
        id: m.id,
        conversationId: m.conversation_id,
        orderId: m.order_id,
        direction: m.direction,
        actor: m.actor,
        messageType: m.message_type,
        body: m.body ?? "",
        providerMessageId: m.provider_message_id,
        deliveryStatus: m.delivery_status,
        metadata: m.metadata ?? {},
        createdAt: m.created_at,
      }));
    const lastMsg = cMsgs[cMsgs.length - 1];
    const custOrders = orders.filter(
      (o: any) =>
        o.status !== "cancelled" &&
        normalizePhone(o.customerPhone) === normalizePhone(c.customer_phone)
    );
    return {
      id: c.id,
      customerPhone: c.customer_phone,
      customerName: c.customer_name,
      status: c.status,
      activeOrderId: c.active_order_id,
      activeOrderNumber: c.active_order_id ? orderNumById.get(c.active_order_id) ?? null : null,
      unreadCount: c.status === "human_active" ? 1 : 0,
      lastMessagePreview: lastMsg?.body ?? "",
      lastMessageAt: c.last_message_at ?? c.updated_at ?? c.created_at,
      humanTakenAt: c.human_taken_at,
      humanTakenBy: c.human_taken_by,
      botResumedAt: c.bot_resumed_at,
      totalCustomerOrders: custOrders.length,
      totalCustomerSpent: roundMoney(custOrders.reduce((acc: number, o: any) => acc + o.total, 0)),
      messages: cMsgs,
    };
  });

  const categories = (catsRes.data ?? []).map((c: any) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    imagePath: c.image_path,
    imageUrl: publicImage(c.image_path) || "",
    displayOrder: c.display_order,
    isActive: Boolean(c.is_active),
  }));

  const rawVariants = varsRes.data ?? [];
  const rawGroups = groupsRes.data ?? [];
  const rawGroupItems = groupItemsRes.data ?? [];
  const rawAddons = addonsRes.data ?? [];

  const products = (prodsRes.data ?? []).map((p: any) => ({
    id: p.id,
    categoryId: p.category_id,
    name: p.name,
    slug: p.slug,
    description: p.description ?? "",
    basePrice: p.base_price !== null ? Number(p.base_price) : null,
    imagePath: p.image_path,
    imageUrl: publicImage(p.image_path) || "",
    isAvailable: Boolean(p.is_available),
    isActive: Boolean(p.is_active),
    featured: false,
    displayOrder: p.display_order,
    preparationTimeMinutes: p.preparation_time_minutes,
    variants: rawVariants
      .filter((v: any) => v.product_id === p.id)
      .map((v: any) => ({
        id: v.id,
        productId: v.product_id,
        name: v.name,
        price: Number(v.price),
        isAvailable: Boolean(v.is_available),
        isActive: Boolean(v.is_active),
        displayOrder: v.display_order,
      })),
    addonGroups: rawGroups
      .filter((g: any) => g.product_id === p.id)
      .map((g: any) => ({
        id: g.id,
        productId: g.product_id,
        name: g.name,
        minSelection: Number(g.min_selection ?? 0),
        maxSelection: Number(g.max_selection ?? 1),
        isRequired: Boolean(g.is_required),
        displayOrder: g.display_order,
        isActive: Boolean(g.is_active),
        addons: rawGroupItems
          .filter((gi: any) => gi.group_id === g.id)
          .map((gi: any) => rawAddons.find((a: any) => a.id === gi.addon_id))
          .filter(Boolean)
          .map((a: any) => ({
            id: a.id,
            name: a.name,
            description: a.description,
            price: Number(a.price),
            imagePath: a.image_path,
            imageUrl: publicImage(a.image_path),
            isAvailable: Boolean(a.is_available),
            isActive: Boolean(a.is_active),
            displayOrder: a.display_order,
          })),
      })),
  }));

  const r = settingsRes.data;
  const priv = (privRes.data ?? null) as Record<string, any> | null;
  const cfg = (priv?.assistant_config ?? {}) as Record<string, unknown>;

  const tz = r?.timezone || "America/Sao_Paulo";
  const clockParts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const partVal = (t: string) => clockParts.find((p) => p.type === t)?.value ?? "";
  const curWeekday = weekdayMap[partVal("weekday")] ?? new Date().getUTCDay();
  const rawHour = Number(partVal("hour"));
  const curHour = Number.isFinite(rawHour) ? (rawHour === 24 ? 0 : rawHour) : 0;
  const curSeconds = curHour * 3600 + (Number(partVal("minute")) || 0) * 60 + (Number(partVal("second")) || 0);

  const parseSec = (val: string | null | undefined): number | null => {
    if (!val) return null;
    const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(val).trim());
    if (!m) return null;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? "0");
  };

  const evalScheduleWindow = (mode: "pickup" | "delivery"): boolean => {
    const rows = hoursRes.data ?? [];
    const todayRow = rows.find((h: any) => h.weekday === curWeekday);
    const prevRow = rows.find((h: any) => h.weekday === (curWeekday + 6) % 7);

    const checkRow = (row: any, checkOvernightCarry: boolean): boolean => {
      if (!row || row.is_closed) return false;
      const openSec = parseSec(mode === "delivery" ? (row.delivery_opens_at ?? row.opens_at) : row.opens_at);
      const closeSec = parseSec(mode === "delivery" ? (row.delivery_closes_at ?? row.closes_at) : row.closes_at);
      if (openSec === null || closeSec === null) return false;
      if (checkOvernightCarry) return closeSec < openSec && curSeconds < closeSec;
      if (closeSec > openSec) return curSeconds >= openSec && curSeconds < closeSec;
      if (closeSec < openSec) return curSeconds >= openSec;
      return false;
    };

    return checkRow(prevRow, true) || checkRow(todayRow, false);
  };

  const withinPickupHours = Boolean(r?.accepts_pickup) && evalScheduleWindow("pickup");
  const withinDeliveryHours = Boolean(r?.accepts_delivery) && evalScheduleWindow("delivery");
  const withinBusinessHours = withinPickupHours || withinDeliveryHours;
  const manualIsOpen = Boolean(r?.is_open);

  const storeSettings = {
    name: r?.name || "Lanchonete Martins",
    slogan: r?.slogan || "Sabor e qualidade em um só lugar!",
    phone: r?.phone || "",
    whatsappPhone: r?.whatsapp_phone || r?.phone || "",
    address: r?.address || "",
    city: r?.city || "Lagoa Formosa",
    state: r?.state || "MG",
    instagramUrl: r?.instagram_url || "",
    deliveryFee: Number(r?.delivery_fee ?? 0),
    minimumOrder: Number(r?.minimum_order ?? 0),
    isOpen: manualIsOpen && withinBusinessHours,
    manualIsOpen,
    withinBusinessHours,
    withinDeliveryHours,
    deliveryOpenNow: manualIsOpen && withinDeliveryHours,
    temporaryPauseReason: "",
    acceptsDelivery: Boolean(r?.accepts_delivery),
    acceptsPickup: Boolean(r?.accepts_pickup),
    paymentMethods: Array.isArray(r?.payment_methods) ? r.payment_methods : ["pix", "cash"],
    pixKeyConfigured: isOwnerOrManager ? Boolean(priv?.pix_key) : true,
    pixKeyType: priv?.pix_key_type || "Celular",
    pixKeyMasked: isOwnerOrManager ? maskPixKey(priv?.pix_key) : "Configurada",
    deliveryEtaMin: Number(r?.delivery_eta_min ?? 30),
    deliveryEtaMax: Number(r?.delivery_eta_max ?? 50),
    pickupEtaMin: Number(r?.pickup_eta_min ?? 20),
    deliveryNeighborhoods: Array.isArray(r?.delivery_neighborhoods) ? r.delivery_neighborhoods : [],
    deliveryInstructions: r?.delivery_instructions || "",
    catalogBannerMessage: "",
    timezone: r?.timezone || "America/Sao_Paulo",
    logoUrl: publicImage(r?.logo_path) || "/images/brand/logo-martins.png",
    businessHours: (hoursRes.data ?? []).map((h: any) => ({
      weekday: h.weekday,
      dayName: WEEKDAY_NAMES[h.weekday] ?? `Dia ${h.weekday}`,
      opensAt: h.opens_at ? String(h.opens_at).slice(0, 5) : null,
      closesAt: h.closes_at ? String(h.closes_at).slice(0, 5) : null,
      deliveryOpensAt: h.delivery_opens_at ? String(h.delivery_opens_at).slice(0, 5) : null,
      deliveryClosesAt: h.delivery_closes_at ? String(h.delivery_closes_at).slice(0, 5) : null,
      isClosed: Boolean(h.is_closed),
      notes: h.notes,
    })),
    exceptions: [],
  };

  const defaultRules = {
    bePoliteAndCordial: true,
    useShortMessages: true,
    avoidLongReplies: true,
    useNaturalLanguage: true,
    beObjectiveAndHelpful: true,
    checkAvailableProducts: true,
    informPricesCorrectly: true,
    explainOptionsAndAddons: true,
    guideToCatalogCheckout: true,
    neverInventItemsOrPrices: true,
    politelyAdmitUncertainty: true,
    escalateUnknownToHuman: true,
    handoffOnCustomerRequest: true,
    handoffOnUnresolvedDoubt: true,
    handoffOnOrderProblem: true,
    handoffOnComplaint: true,
    handoffOutsideRules: true,
  };
  const savedRules =
    cfg.rules && typeof cfg.rules === "object" && !Array.isArray(cfg.rules)
      ? (cfg.rules as Record<string, unknown>)
      : {};
  const mergedRules: Record<string, boolean> = { ...defaultRules };
  for (const key of Object.keys(defaultRules)) {
    if (typeof savedRules[key] === "boolean") {
      mergedRules[key] = savedRules[key] as boolean;
    }
  }

  const rawCommStyle = typeof cfg.communication_style === "string" ? cfg.communication_style : "curto";
  const communicationStyle =
    rawCommStyle === "equilibrado" || rawCommStyle === "detalhado" ? rawCommStyle : "curto";

  const assistantSettings = canAssistantFull
    ? {
        enabled: cfg.enabled !== false,
        assistantName:
          typeof cfg.assistant_name === "string" && cfg.assistant_name.trim()
            ? cfg.assistant_name.trim()
            : "Atendente Martins",
        personality:
          typeof cfg.personality === "string"
            ? cfg.personality
            : "Simpático, acolhedor e rápido nas respostas",
        communicationStyle,
        mainGoal:
          typeof cfg.main_goal === "string" && cfg.main_goal.trim()
            ? cfg.main_goal.trim()
            : "Tirar dúvidas sobre lanches, preços e entrega, ajudar o cliente a escolher e confirmar pedidos com agilidade.",
        instructions: typeof cfg.instructions === "string" ? cfg.instructions : "",
        welcomeMessage:
          typeof cfg.welcome_message === "string"
            ? cfg.welcome_message
            : "Olá! Bem-vindo(a) à Lanchonete Martins! Como posso te ajudar hoje?",
        autoReplyEnabled: cfg.auto_reply_enabled !== false,
        allowHumanHandoff: cfg.allow_human_handoff !== false,
        autoPauseOnHumanReply: cfg.auto_pause_on_human_reply !== false,
        allowAutoResume: cfg.allow_auto_resume !== false,
        handoffKeywords: Array.isArray(cfg.handoff_keywords)
          ? cfg.handoff_keywords
          : ["atendente", "humano", "corrigir", "alterar", "cancelar"],
        resumeCommand: typeof cfg.resume_command === "string" ? cfg.resume_command : "#bot",
        closeCommand: typeof cfg.close_command === "string" ? cfg.close_command : "#encerrar",
        primaryModel:
          typeof cfg.openrouter_model === "string"
            ? cfg.openrouter_model
            : "baidu/ernie-5.5-flash-preview:free",
        fallbackModels: Array.isArray(cfg.openrouter_fallback_models)
          ? cfg.openrouter_fallback_models
          : [],
        rules: mergedRules,
        faqs: Array.isArray(cfg.faqs) ? cfg.faqs : [],
        orderStatusNotifications: mergeNotificationSettings(cfg.order_status_notifications),
      }
    : {
        enabled: true,
        assistantName: "Atendente Martins",
        personality: "",
        communicationStyle: "curto",
        mainGoal: "",
        instructions: "",
        welcomeMessage: "",
        autoReplyEnabled: true,
        allowHumanHandoff: true,
        autoPauseOnHumanReply: true,
        allowAutoResume: true,
        handoffKeywords: [],
        resumeCommand: "",
        closeCommand: "",
        primaryModel: "",
        fallbackModels: [],
        rules: defaultRules,
        faqs: [],
        orderStatusNotifications: mergeNotificationSettings(null),
      };

  const invItems = (invItemsRes.data ?? []).map((i: any) => ({
    id: i.id,
    name: i.name,
    description: i.description ?? "",
    unit: i.unit,
    currentQuantity: Number(i.current_quantity),
    minimumQuantity: Number(i.minimum_quantity),
    unitCost: isOwnerOrManager ? Number(i.unit_cost) : 0,
    supplier: isOwnerOrManager ? (i.supplier ?? "") : "",
    active: Boolean(i.is_active),
    updatedAt: i.updated_at,
  }));
  const invNameMap = new Map(invItems.map((i: any) => [i.id, { name: i.name, unit: i.unit }]));

  const inventoryMovements = (invMovsRes.data ?? []).map((m: any) => ({
    id: m.id,
    itemId: m.item_id,
    itemName: invNameMap.get(m.item_id)?.name ?? "Insumo",
    type: m.type,
    quantityDelta: Number(m.quantity_delta),
    unit: invNameMap.get(m.item_id)?.unit ?? "un",
    reason: m.reason ?? "",
    orderNumber: m.order_id ? orderNumById.get(m.order_id) ?? null : null,
    performedBy: m.performed_by,
    createdAt: m.created_at,
  }));

  const prodNameMap = new Map(products.map((p: any) => [p.id, p.name]));
  const productRecipes = (recipesRes.data ?? []).map((rec: any) => ({
    productId: rec.product_id,
    productName: prodNameMap.get(rec.product_id) ?? "Produto",
    autoDeductPolicy: rec.auto_deduct_policy,
    ingredients: Array.isArray(rec.ingredients) ? rec.ingredients : [],
  }));

  const financialTransactions = (finTxRes.data ?? []).map((t: any) => ({
    id: t.id,
    type: t.type,
    date: t.entry_date,
    category: t.category,
    description: t.description,
    amount: Number(t.amount),
    paymentMethod: t.payment_method,
    status: t.status,
    orderId: t.order_id,
    createdBy: t.created_by,
  }));

  const dailyClosings = (closingsRes.data ?? []).map((c: any) => ({
    id: c.id,
    date: c.closing_date,
    totalOrders: Number(c.total_orders),
    cancelledOrders: Number(c.cancelled_orders),
    grossSales: Number(c.gross_sales),
    discounts: Number(c.discounts),
    netRevenue: Number(c.net_revenue),
    receivedCash: Number(c.received_cash),
    receivedPix: Number(c.received_pix),
    expenses: Number(c.expenses),
    divergence: Number(c.divergence),
    notes: c.notes ?? "",
    closedBy: c.closed_by,
    closedAt: c.closed_at,
  }));

  const teamMembers = (teamRes.data ?? []).map((u: any) => {
    const parts = String(u.name ?? "").trim().split(/\s+/).filter(Boolean);
    const avatarInitials =
      parts.length === 0
        ? "AD"
        : parts.length === 1
          ? parts[0].slice(0, 2).toUpperCase()
          : `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    return {
      id: u.id,
      authUserId: u.auth_user_id ?? null,
      name: u.name,
      email: u.email,
      phone: u.phone ?? "",
      role: u.role,
      active: Boolean(u.is_active),
      avatarInitials,
      authMode: "supabase",
      lastLoginAt: u.last_login_at,
      createdAt: u.created_at,
    };
  });

  const auditLogs = (auditRes.data ?? []).map((a: any) => ({
    id: a.id,
    actorName: a.actor_name,
    actorRole: a.actor_role,
    category: a.category,
    action: a.action,
    targetEntity: a.target_entity,
    targetId: a.target_id,
    beforeValue: a.before_value,
    afterValue: a.after_value,
    createdAt: a.created_at,
  }));

  return json({
    ok: true,
    actor,
    orders,
    sales_series_90d: isOwnerOrManager ? buildSalesSeries90d(rawOrders) : [],
    categories,
    products,
    conversations,
    store_settings: storeSettings,
    assistant_settings: assistantSettings,
    inventory_items: invItems,
    inventory_movements: inventoryMovements,
    product_recipes: productRecipes,
    financial_transactions: financialTransactions,
    daily_closings: dailyClosings,
    team_members: teamMembers,
    audit_logs: auditLogs,
  });
}

async function handleAdminRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const segments = url.pathname.split("/").filter(Boolean);
  const fnIdx = segments.indexOf("martins-admin");
  const sub = fnIdx >= 0 ? segments.slice(fnIdx + 1) : segments;
  const [res0 = "", res1 = "", res2 = "", res3 = ""] = sub;

  try {
    if (req.method === "GET" && (res0 === "health" || res0 === "")) {
      return json({ ok: true, service: "lanchonete-martins-admin" });
    }

    if (req.method === "GET" && res0 === "bootstrap") {
      const auth = await requireAdmin(req, ["owner", "manager", "attendant", "kitchen"]);
      if (auth.error) return auth.error;
      return await handleBootstrap(auth.actor!);
    }

    if (res0 === "whatsapp" && res1 === "groups" && req.method === "GET") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      return await fetchAttendanceGroups();
    }

    if (res0 === "whatsapp" && res1 === "instances") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;

      if (req.method === "GET" && !res2) {
        const requestedMode = (url.searchParams.get("mode") ?? "").trim().toLowerCase();
        const isGroupOnlyQuery = requestedMode === "group" || requestedMode === "grupo";
        const [attendance, kitchen, kitchenConfig] = await Promise.all([
          fetchChannelStatus("attendance"),
          isGroupOnlyQuery
            ? Promise.resolve({
                channel: "kitchen" as WhatsAppChannelKey,
                instanceName: "cozinha",
                instanceId: null,
                connected: false,
                loggedIn: false,
                connectedPhone: null,
                tokenConfigured: false,
                webhookProtected: false,
                aiIsolated: true,
                checkedAt: new Date().toISOString(),
                error: null,
              })
            : fetchChannelStatus("kitchen"),
          loadKitchenDispatchConfig(),
        ]);
        return json({
          ok: true,
          instances: { attendance, kitchen },
          kitchen_config: kitchenConfig,
        });
      }

      if (res2 === "attendance" || res2 === "kitchen") {
        const channel = res2 as WhatsAppChannelKey;
        if (req.method === "POST" && res3 === "connect") {
          const rl = await enforceAdminRateLimit(`admin_wa_conn:${auth.actor!.userId}`, 6, 60);
          if (rl) return rl;
          return await handleChannelConnectAndQr(auth.actor!, channel);
        }
        if (req.method === "GET" && res3 === "qr") {
          return await handleChannelPollQr(channel);
        }
        if (req.method === "POST" && res3 === "disconnect") {
          return await handleChannelDisconnect(auth.actor!, channel);
        }
      }
    }

    if (res0 === "whatsapp" && res1 === "kitchen-group") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;

      if (req.method === "PUT" && !res2) {
        const parsedBody = await readJsonBody(req);
        if (!parsedBody.ok) return parsedBody.response;
        const body = parsedBody.body;

        const rawMode = String(body.mode ?? "group").trim().toLowerCase();
        const nextMode: "group" | "dual_whatsapp" =
          rawMode === "dual_whatsapp" || rawMode === "whatsapp" || rawMode === "dual"
            ? "dual_whatsapp"
            : "group";
        const rawJid = body.groupJid === null ? "" : String(body.groupJid ?? "").trim().toLowerCase();
        const rawName = body.groupName === null ? "" : String(body.groupName ?? "").trim().slice(0, 80);

        if (rawJid && !/^[0-9-]{8,30}@g\.us$/i.test(rawJid)) {
          return json(
            { error: "ID de grupo inválido. Selecione um grupo da lista ou informe um ID terminado em @g.us." },
            400
          );
        }

        const prevKitchen = await loadKitchenDispatchConfig();
        const patchCfg: Record<string, unknown> = {
          kitchen_dispatch_mode: nextMode,
        };
        if ("groupJid" in body) {
          patchCfg.kitchen_group_jid = rawJid || null;
          patchCfg.kitchen_group_name = rawJid ? rawName || "Grupo da Cozinha" : null;
          if (!rawJid || rawJid !== prevKitchen.groupJid) {
            patchCfg.kitchen_group_invite_url = null;
          }
        }

        const { error: updErr } = await db.rpc("merge_assistant_config", { p_patch: patchCfg });
        if (updErr) {
          console.error("merge_assistant_config failed on kitchen-group PUT:", updErr);
          return json({ error: "Não foi possível atualizar o grupo da cozinha." }, 500);
        }

        const prevGroup = String(prevKitchen.groupName ?? prevKitchen.groupJid ?? "Nenhum");
        const nextGroup = rawJid ? `${rawName || rawJid} (${rawJid})` : "Nenhum";
        await writeAudit(
          auth.actor!,
          "assistant",
          nextMode === "group"
            ? "Grupo da cozinha atualizado"
            : "Modo de envio da cozinha alterado para WhatsApp dedicado",
          "WhatsApp Cozinha",
          nextMode === "group" ? rawName || "Grupo da Cozinha" : "WhatsApp Dedicado",
          prevGroup,
          nextMode === "group" ? nextGroup : "WhatsApp da Cozinha separado"
        );

        const kitchenConfig = await loadKitchenDispatchConfig();
        return json({ ok: true, kitchen_config: kitchenConfig });
      }

      if (req.method === "POST" && res2 === "create") {
        const rl = await enforceAdminRateLimit(`admin_wa_grp_create:${auth.actor!.userId}`, 3, 300);
        if (rl) return rl;
        const parsedBody = await readJsonBody(req);
        if (!parsedBody.ok) return parsedBody.response;
        const body = parsedBody.body;
        return await createAttendanceKitchenGroup(
          auth.actor!,
          body.groupName,
          body.participants ?? body.participantPhone
        );
      }

      if (req.method === "POST" && res2 === "invite-link") {
        return await fetchKitchenGroupInviteLink(auth.actor!);
      }

      if (req.method === "POST" && res2 === "test") {
        const rl = await enforceAdminRateLimit(`admin_wa_grp_test:${auth.actor!.userId}`, 5, 300);
        if (rl) return rl;
        const kitchenConfig = await loadKitchenDispatchConfig();
        const targetJid = kitchenConfig.groupJid ?? "";
        if (!/^[0-9-]{8,30}@g\.us$/i.test(targetJid)) {
          return json({ error: "Selecione e salve um grupo da cozinha antes de testar o envio." }, 400);
        }
        const testMsg = [
          "🧪 *Teste de conexão — Lanchonete Martins*",
          "",
          "Este grupo está configurado para receber os pedidos confirmados da cozinha automaticamente!",
        ].join("\n");
        const sendRes = await sendEvolutionText(targetJid, testMsg);
        if (!sendRes.ok) {
          console.error("Kitchen group test send failed:", sendRes.error);
          return json(
            {
              ok: false,
              error:
                "Não foi possível enviar a mensagem de teste para o grupo. Verifique se o WhatsApp de Atendimento está conectado.",
            },
            502
          );
        }
        await writeAudit(
          auth.actor!,
          "assistant",
          "Teste enviado para o grupo da cozinha",
          "WhatsApp Cozinha",
          kitchenConfig.groupName || targetJid,
          null,
          "Mensagem de teste entregue"
        );
        return json({ ok: true, provider_message_id: sendRes.providerMessageId });
      }
    }

    if (req.method === "POST" && res0 === "store" && res1 === "toggle") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 4_096);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;
      if (typeof body.is_open !== "boolean") {
        return json({ error: "Informe explicitamente o novo estado da loja (is_open: true ou false)." }, 400);
      }
      const nextOpen = body.is_open;
      const { data: current } = await db
        .from("restaurant_public_settings")
        .select("is_open")
        .eq("id", 1)
        .single();
      const { error } = await db
        .from("restaurant_public_settings")
        .update({ is_open: nextOpen })
        .eq("id", 1);
      if (error) {
        console.error("store/toggle DB error:", error);
        return json({ error: "Não foi possível alterar o status da loja." }, 500);
      }
      await writeAudit(
        auth.actor!,
        "store_status",
        nextOpen ? "Loja aberta manualmente" : "Loja fechada manualmente",
        "Status da Loja",
        "Lanchonete Martins",
        Boolean(current?.is_open) ? "Aberta" : "Fechada",
        nextOpen ? "Aberta" : "Fechada"
      );
      return json({ ok: true, is_open: nextOpen });
    }

    if (req.method === "PUT" && res0 === "store" && res1 === "settings") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const { data: beforeRow } = await db
        .from("restaurant_public_settings")
        .select("phone, whatsapp_phone")
        .eq("id", 1)
        .maybeSingle();

      const patch: Record<string, unknown> = {};
      const allowedFields: Record<string, string> = {
        name: "name",
        slogan: "slogan",
        phone: "phone",
        whatsappPhone: "whatsapp_phone",
        address: "address",
        city: "city",
        state: "state",
        instagramUrl: "instagram_url",
        deliveryFee: "delivery_fee",
        minimumOrder: "minimum_order",
        acceptsDelivery: "accepts_delivery",
        acceptsPickup: "accepts_pickup",
        paymentMethods: "payment_methods",
        deliveryEtaMin: "delivery_eta_min",
        deliveryEtaMax: "delivery_eta_max",
        pickupEtaMin: "pickup_eta_min",
        deliveryNeighborhoods: "delivery_neighborhoods",
        deliveryInstructions: "delivery_instructions",
      };
      for (const [camel, snake] of Object.entries(allowedFields)) {
        if (camel in body) patch[snake] = body[camel];
      }

      if ("delivery_fee" in patch) {
        const fee = Number(patch.delivery_fee);
        if (!Number.isFinite(fee) || fee < 0 || fee > 500) {
          return json({ error: "Taxa de entrega inválida (deve estar entre R$ 0,00 e R$ 500,00)." }, 400);
        }
        patch.delivery_fee = roundMoney(fee);
      }
      if ("minimum_order" in patch) {
        const minOrder = Number(patch.minimum_order);
        if (!Number.isFinite(minOrder) || minOrder < 0 || minOrder > 1000) {
          return json({ error: "Pedido mínimo inválido (deve estar entre R$ 0,00 e R$ 1.000,00)." }, 400);
        }
        patch.minimum_order = roundMoney(minOrder);
      }
      if ("delivery_eta_min" in patch) {
        const v = Math.round(Number(patch.delivery_eta_min));
        if (!Number.isFinite(v) || v < 5 || v > 240) {
          return json({ error: "Tempo mínimo de entrega inválido." }, 400);
        }
        patch.delivery_eta_min = v;
      }
      if ("delivery_eta_max" in patch) {
        const v = Math.round(Number(patch.delivery_eta_max));
        if (!Number.isFinite(v) || v < 5 || v > 240) {
          return json({ error: "Tempo máximo de entrega inválido." }, 400);
        }
        patch.delivery_eta_max = v;
      }
      if (
        typeof patch.delivery_eta_min === "number" &&
        typeof patch.delivery_eta_max === "number" &&
        patch.delivery_eta_min > patch.delivery_eta_max
      ) {
        return json({ error: "O tempo mínimo de entrega não pode ser maior que o máximo." }, 400);
      }
      if ("pickup_eta_min" in patch) {
        const v = Math.round(Number(patch.pickup_eta_min));
        if (!Number.isFinite(v) || v < 5 || v > 180) {
          return json({ error: "Tempo estimado de retirada inválido." }, 400);
        }
        patch.pickup_eta_min = v;
      }
      if ("accepts_delivery" in patch) patch.accepts_delivery = Boolean(patch.accepts_delivery);
      if ("accepts_pickup" in patch) patch.accepts_pickup = Boolean(patch.accepts_pickup);
      if ("payment_methods" in patch) {
        if (!Array.isArray(patch.payment_methods)) {
          return json({ error: "Formas de pagamento inválidas." }, 400);
        }
        const cleanedMethods = Array.from(
          new Set(
            patch.payment_methods
              .map((m: unknown) => String(m ?? "").trim().toLowerCase())
              .filter((m: string) => m === "pix" || m === "cash")
          )
        );
        if (cleanedMethods.length === 0) {
          return json({ error: "Mantenha ao menos uma forma de pagamento ativa (Pix ou Dinheiro)." }, 400);
        }
        patch.payment_methods = cleanedMethods;
      }
      if ("delivery_neighborhoods" in patch) {
        if (!Array.isArray(patch.delivery_neighborhoods)) {
          return json({ error: "Lista de bairros inválida." }, 400);
        }
        patch.delivery_neighborhoods = patch.delivery_neighborhoods
          .slice(0, 100)
          .map((n: unknown) => String(n ?? "").trim().slice(0, 80))
          .filter(Boolean);
      }
      if ("name" in patch) patch.name = String(patch.name ?? "").trim().slice(0, 120);
      if ("slogan" in patch) patch.slogan = String(patch.slogan ?? "").trim().slice(0, 180);
      if ("address" in patch) patch.address = String(patch.address ?? "").trim().slice(0, 220);
      if ("city" in patch) patch.city = String(patch.city ?? "").trim().slice(0, 80);
      if ("state" in patch) patch.state = String(patch.state ?? "").trim().slice(0, 20);
      if ("delivery_instructions" in patch) {
        patch.delivery_instructions = String(patch.delivery_instructions ?? "").trim().slice(0, 500);
      }

      const normalizeCatalogBrPhone = (raw: unknown): string | null => {
        const digits = String(raw ?? "").replace(/\D/g, "");
        const local =
          digits.startsWith("55") && (digits.length === 12 || digits.length === 13)
            ? digits.slice(2)
            : digits;
        if (local.length !== 10 && local.length !== 11) return null;
        return `55${local}`;
      };

      const formatBrPhoneDisplay = (raw: string | null | undefined): string => {
        const digits = String(raw ?? "").replace(/\D/g, "");
        const local = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
        if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
        if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
        return raw || "—";
      };

      if ("instagram_url" in patch) {
        const rawInsta = String(patch.instagram_url ?? "").trim();
        if (rawInsta) {
          let validUrl = false;
          try {
            const u = new URL(rawInsta);
            validUrl = u.protocol === "https:";
          } catch {
            validUrl = false;
          }
          if (!validUrl) {
            return json({ error: "Informe uma URL válida iniciando com https:// para o Instagram." }, 400);
          }
          patch.instagram_url = rawInsta.slice(0, 300);
        } else {
          patch.instagram_url = null;
        }
      }

      if ("whatsapp_phone" in patch) {
        const normalizedWa = normalizeCatalogBrPhone(patch.whatsapp_phone);
        if (!normalizedWa) {
          return json(
            { error: "Informe um número de WhatsApp válido com DDD (10 ou 11 dígitos)." },
            400
          );
        }
        patch.whatsapp_phone = normalizedWa;
        if (!("phone" in patch) || !normalizeCatalogBrPhone(patch.phone)) {
          patch.phone = normalizedWa;
        }
      }
      if ("phone" in patch) {
        const normalizedPhone = normalizeCatalogBrPhone(patch.phone);
        if (!normalizedPhone) {
          return json(
            { error: "Informe um telefone válido com DDD (10 ou 11 dígitos)." },
            400
          );
        }
        patch.phone = normalizedPhone;
      }

      if (Object.keys(patch).length > 0) {
        const { error } = await db
          .from("restaurant_public_settings")
          .update(patch)
          .eq("id", 1);
        if (error) {
          console.error("store/settings update error:", error);
          return json({ error: "Não foi possível salvar as configurações da loja." }, 400);
        }
      }
      if (Array.isArray(body.businessHours)) {
        if (body.businessHours.length > 7) {
          return json({ error: "Lista de horários inválida." }, 400);
        }
        for (const h of body.businessHours) {
          const wd = Number(h.weekday);
          if (!Number.isInteger(wd) || wd < 0 || wd > 6) {
            return json({ error: "Dia da semana inválido nos horários de funcionamento." }, 400);
          }
          const isClosed = Boolean(h.isClosed);
          const opensAt = isClosed ? null : String(h.opensAt ?? "").trim();
          const closesAt = isClosed ? null : String(h.closesAt ?? "").trim();
          const deliveryOpensAt = isClosed ? null : String(h.deliveryOpensAt ?? h.opensAt ?? "").trim();
          const deliveryClosesAt = isClosed ? null : String(h.deliveryClosesAt ?? h.closesAt ?? "").trim();
          if (
            !isClosed &&
            (!TIME_HM_RE.test(opensAt ?? "") ||
              !TIME_HM_RE.test(closesAt ?? "") ||
              (deliveryOpensAt && !TIME_HM_RE.test(deliveryOpensAt)) ||
              (deliveryClosesAt && !TIME_HM_RE.test(deliveryClosesAt)))
          ) {
            return json({ error: "Formato de horário inválido (use HH:MM)." }, 400);
          }
          const { error: bhErr } = await db
            .from("business_hours")
            .update({
              is_closed: isClosed,
              opens_at: opensAt,
              closes_at: closesAt,
              delivery_opens_at: deliveryOpensAt || opensAt,
              delivery_closes_at: deliveryClosesAt || closesAt,
              notes: h.notes ? String(h.notes).trim().slice(0, 160) : null,
            })
            .eq("weekday", wd);
          if (bhErr) {
            console.error("business_hours update error:", bhErr);
            return json({ error: "Não foi possível atualizar os horários de funcionamento." }, 400);
          }
        }
      }

      const prevWa = beforeRow?.whatsapp_phone ?? beforeRow?.phone ?? null;
      const nextWa = typeof patch.whatsapp_phone === "string" ? patch.whatsapp_phone : null;
      const phoneChanged = Boolean(nextWa && nextWa !== prevWa);

      await writeAudit(
        auth.actor!,
        "settings",
        phoneChanged
          ? "Número do WhatsApp do catálogo atualizado"
          : "Configurações da loja atualizadas",
        phoneChanged ? "Telefone do Catálogo" : "Minha Loja",
        "Lanchonete Martins",
        phoneChanged ? formatBrPhoneDisplay(prevWa) : null,
        phoneChanged ? formatBrPhoneDisplay(nextWa) : "Dados e horários salvos"
      );
      return json({
        ok: true,
        phone: (patch.phone as string | undefined) ?? beforeRow?.phone ?? null,
        whatsapp_phone: (patch.whatsapp_phone as string | undefined) ?? beforeRow?.whatsapp_phone ?? null,
      });
    }

    if (req.method === "PUT" && res0 === "store" && res1 === "pix") {
      const auth = await requireAdmin(req, ["owner"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 4_096);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const allowedTypes = ["Celular", "CPF", "CNPJ", "E-mail", "Chave aleatória"] as const;
      const rawType = String(body.pixKeyType ?? "Celular").trim();
      const pixKeyType = (allowedTypes as readonly string[]).includes(rawType) ? rawType : "Celular";
      const rawKey = String(body.pixKey ?? "").trim();

      if (!rawKey) {
        return json({ error: "Informe a chave Pix do estabelecimento." }, 400);
      }

      let cleanKey = rawKey;
      if (pixKeyType === "Celular") {
        const d = rawKey.replace(/\D/g, "");
        const local = d.startsWith("55") && (d.length === 12 || d.length === 13) ? d.slice(2) : d;
        if (local.length !== 10 && local.length !== 11) {
          return json({ error: "Informe um celular válido com DDD (10 ou 11 dígitos)." }, 400);
        }
        cleanKey = local;
      } else if (pixKeyType === "CPF") {
        const d = rawKey.replace(/\D/g, "");
        if (d.length !== 11) {
          return json({ error: "Informe um CPF válido com 11 dígitos." }, 400);
        }
        cleanKey = d;
      } else if (pixKeyType === "CNPJ") {
        const d = rawKey.replace(/\D/g, "");
        if (d.length !== 14) {
          return json({ error: "Informe um CNPJ válido com 14 dígitos." }, 400);
        }
        cleanKey = d;
      } else if (pixKeyType === "E-mail") {
        const email = rawKey.toLowerCase();
        if (!EMAIL_RE.test(email)) {
          return json({ error: "Informe um e-mail válido para a chave Pix." }, 400);
        }
        cleanKey = email;
      } else if (pixKeyType === "Chave aleatória") {
        if (rawKey.length < 20 || rawKey.length > 120) {
          return json({ error: "Informe uma chave aleatória válida." }, 400);
        }
        cleanKey = rawKey;
      }

      const { data: beforePriv } = await db
        .from("restaurant_private_settings")
        .select("pix_key, pix_key_type")
        .eq("id", 1)
        .maybeSingle();

      const { error: updErr } = await db
        .from("restaurant_private_settings")
        .update({
          pix_key: cleanKey,
          pix_key_type: pixKeyType,
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1);

      if (updErr) {
        console.error("store/pix update error:", updErr);
        return json({ error: "Não foi possível salvar a chave Pix." }, 500);
      }

      const prevMasked = beforePriv?.pix_key
        ? `${beforePriv.pix_key_type || "Pix"}: ${maskPixKey(beforePriv.pix_key)}`
        : "Não cadastrada";
      const nextMasked = `${pixKeyType}: ${maskPixKey(cleanKey)}`;

      await writeAudit(
        auth.actor!,
        "settings",
        "Chave Pix do estabelecimento atualizada",
        "Pagamentos",
        "Lanchonete Martins",
        prevMasked,
        nextMasked
      );

      return json({
        ok: true,
        pixKeyConfigured: true,
        pixKeyType,
        pixKeyMasked: maskPixKey(cleanKey),
      });
    }

    if (req.method === "PATCH" && res0 === "orders" && res1 && res2 === "status") {
      const auth = await requireAdmin(req, ["owner", "manager", "attendant", "kitchen"]);
      if (auth.error) return auth.error;
      if (!UUID_RE.test(res1)) {
        return json({ error: "Identificador de pedido inválido." }, 400);
      }
      const parsedBody = await readJsonBody(req, 8_192);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const nextStatus = String(body.status ?? "") as OrderStatus;
      const note = String(body.note ?? "").trim().slice(0, 300) || null;
      const autoConfirm = Boolean(body.autoConfirm);
      const autoDispatchDelivery = Boolean(body.autoDispatchDelivery);

      const { data: txRes, error: txErr } = await db.rpc("transition_order_status_atomic", {
        p_order_id: res1,
        p_target_status: nextStatus,
        p_note: note,
        p_actor_name: auth.actor!.name,
        p_actor_role: auth.actor!.role,
        p_auto_confirm: autoConfirm,
        p_auto_dispatch_delivery: autoDispatchDelivery,
      });

      if (txErr || !txRes?.ok) {
        const code = txErr?.code ?? "";
        if (code === "P0002") return json({ error: txErr?.message || "Pedido não encontrado." }, 404);
        if (code === "42501") {
          return json(
            {
              error:
                txErr?.message ||
                "Seu perfil de acesso não tem permissão para mover este pedido para esse status.",
            },
            403
          );
        }
        if (code === "22023") {
          return json(
            { error: txErr?.message || "Alteração de status não permitida para este pedido." },
            400
          );
        }
        console.error("transition_order_status_atomic error:", txErr);
        return json({ error: "Não foi possível atualizar o status do pedido." }, 500);
      }

      const finalStatus = String(txRes.final_status ?? nextStatus) as OrderStatus;
      const previousStatus = String(txRes.previous_status ?? "");
      const orderNumber = Number(txRes.order_number ?? 0);
      const isIdempotent = Boolean(txRes.idempotent);

      let kitchenDispatched = false;
      if (!isIdempotent && Boolean(txRes.needs_kitchen_dispatch)) {
        kitchenDispatched = await dispatchOrderToKitchenIfNeeded(res1, auth.actor!.name);
      }

      // Processa a fila Transactional Outbox APÓS o commit do banco (nunca bloqueia a cozinha se o WhatsApp falhar)
      const notificationSummary = await processOrderCustomerNotifications(
        db,
        sendCustomerNotificationText,
        {
          orderId: res1,
          limit: 5,
          workerId: `martins-admin-status:${auth.actor!.role}`,
        }
      );

      // Varredura oportunista leve de retentativas vencidas (não bloqueia em caso de erro)
      await processOrderCustomerNotifications(db, sendCustomerNotificationText, {
        limit: 3,
        workerId: "martins-admin-sweep",
      }).catch(() => {});

      if (!isIdempotent) {
        await writeAudit(
          auth.actor!,
          finalStatus === "cancelled" ? "cancellation" : "order",
          "Status do pedido atualizado",
          "Pedidos",
          `#${orderNumber}`,
          previousStatus,
          finalStatus
        );
      }

      return json({
        ok: true,
        idempotent: isIdempotent,
        order_id: res1,
        status: finalStatus,
        steps: Array.isArray(txRes.steps) ? txRes.steps : [],
        kitchen_dispatched: kitchenDispatched,
        notifications: notificationSummary,
      });
    }

    if (
      req.method === "POST" &&
      res0 === "orders" &&
      res1 &&
      res2 === "notifications" &&
      res3 &&
      sub[4] === "resend"
    ) {
      const auth = await requireAdmin(req, ["owner", "manager", "attendant"]);
      if (auth.error) return auth.error;
      if (!UUID_RE.test(res1) || !UUID_RE.test(res3)) {
        return json({ error: "Identificadores inválidos para reenvio." }, 400);
      }
      const rl = await enforceAdminRateLimit(`admin_notif_resend:${auth.actor!.userId}`, 10, 60);
      if (rl) return rl;

      const { data: reqRes, error: reqErr } = await db.rpc("requeue_order_customer_notification", {
        p_order_id: res1,
        p_notification_id: res3,
        p_actor_name: auth.actor!.name,
      });
      if (reqErr || !reqRes?.ok) {
        const code = reqErr?.code ?? "";
        if (code === "P0002") return json({ error: reqErr?.message || "Notificação não encontrada." }, 404);
        if (code === "22023") return json({ error: reqErr?.message || "Reenvio não permitido." }, 400);
        console.error("requeue_order_customer_notification error:", reqErr);
        return json({ error: "Não foi possível preparar o reenvio da notificação." }, 500);
      }

      const summary = await processOrderCustomerNotifications(db, sendCustomerNotificationText, {
        orderId: res1,
        limit: 3,
        workerId: `martins-admin-resend:${auth.actor!.userId.slice(0, 8)}`,
      });

      const { data: ord } = await db
        .from("orders")
        .select("order_number")
        .eq("id", res1)
        .maybeSingle();

      await writeAudit(
        auth.actor!,
        "assistant",
        "Reenvio manual de notificação de pedido",
        "Notificações WhatsApp",
        `#${ord?.order_number ?? res1}`,
        String(reqRes.event_type ?? ""),
        summary.sent > 0
          ? `Enviado (reenvio #${reqRes.resend_count})`
          : "Pendente/falha — nova tentativa registrada"
      );

      if (summary.sent === 0 && summary.failed > 0) {
        return json(
          {
            ok: false,
            error: "Não foi possível entregar a mensagem no WhatsApp agora. Verifique a conexão.",
            summary,
          },
          502
        );
      }

      return json({
        ok: true,
        summary,
        message:
          summary.sent > 0
            ? "Notificação reenviada com sucesso ao WhatsApp do cliente!"
            : "Reenvio agendado na fila automática (aguardando reconexão do WhatsApp).",
      });
    }

    if (res0 === "notifications" && res1 === "process" && req.method === "POST") {
      const cronSecret = Deno.env.get("NOTIFICATIONS_CRON_SECRET")?.trim() ?? "";
      const suppliedCron = req.headers.get("x-cron-secret")?.trim() ?? "";
      let authorizedByCron = false;
      if (cronSecret && suppliedCron && (await timingSafeEqualSecret(suppliedCron, cronSecret))) {
        authorizedByCron = true;
      }

      let workerId = "martins-cron-worker";
      if (!authorizedByCron) {
        const auth = await requireAdmin(req, ["owner", "manager"]);
        if (auth.error) return auth.error;
        workerId = `martins-manual-sweep:${auth.actor!.userId.slice(0, 8)}`;
      }

      const parsedBody = await readJsonBody(req, 4_096);
      if (!parsedBody.ok) return parsedBody.response;
      const rawLimit = Number(parsedBody.body.limit ?? 15);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(25, Math.round(rawLimit))) : 15;

      const summary = await processOrderCustomerNotifications(db, sendCustomerNotificationText, {
        limit,
        workerId,
      });

      return json({ ok: true, summary });
    }

    if (res0 === "notifications" && res1 === "config" && req.method === "PUT") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 32_768);
      if (!parsedBody.ok) return parsedBody.response;

      const validation = validateAndSanitizeNotificationSettings(parsedBody.body);
      if (!validation.ok) {
        return json({ error: validation.error }, 400);
      }

      const { error } = await db.rpc("merge_assistant_config", {
        p_patch: { order_status_notifications: validation.settings },
      });
      if (error) {
        console.error("notifications/config merge error:", error);
        return json({ error: "Não foi possível salvar as configurações de notificações." }, 500);
      }

      await writeAudit(
        auth.actor!,
        "assistant",
        "Configurações de notificações automáticas de pedidos atualizadas",
        "Notificações WhatsApp",
        "Lanchonete Martins",
        null,
        validation.settings.enabled ? "Notificações ativas" : "Notificações desativadas"
      );

      return json({ ok: true, settings: validation.settings });
    }

    if (req.method === "POST" && res0 === "orders" && res1 === "manual") {
      const auth = await requireAdmin(req, ["owner", "manager", "attendant"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 32_768);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const customerName = String(body.customerName ?? "").trim().slice(0, 120);
      const customerPhone = normalizePhone(body.customerPhone);
      const deliveryType = body.deliveryType === "pickup" ? "pickup" : "delivery";
      const deliveryAddress = deliveryType === "delivery" ? String(body.deliveryAddress ?? "").trim().slice(0, 220) : null;
      const paymentMethod = body.paymentMethod === "cash" ? "cash" : "pix";
      const rawItems = Array.isArray(body.items) ? body.items : [];

      if (!customerName || customerPhone.length < 12 || customerPhone.length > 15) {
        return json({ error: "Informe um nome e telefone com DDD válidos para o cliente." }, 400);
      }
      if (deliveryType === "delivery" && (!deliveryAddress || deliveryAddress.length < 4)) {
        return json({ error: "Informe o endereço completo para pedidos de delivery." }, 400);
      }
      if (rawItems.length === 0 || rawItems.length > 50) {
        return json({ error: "Informe entre 1 e 50 itens válidos no pedido." }, 400);
      }

      const [{ data: pubSettings }, { data: dbProducts }, { data: dbVariants }] = await Promise.all([
        db.from("restaurant_public_settings").select("delivery_fee").eq("id", 1).single(),
        db.from("products").select("id,name,base_price,is_available,is_active"),
        db.from("product_variants").select("id,product_id,name,price,is_available,is_active"),
      ]);

      const prodMap = new Map((dbProducts ?? []).map((p: any) => [p.id, p]));
      const varMap = new Map((dbVariants ?? []).map((v: any) => [v.id, v]));
      const activeVariantsByProduct = new Map<string, any[]>();
      for (const v of dbVariants ?? []) {
        if (v.is_active) {
          const arr = activeVariantsByProduct.get(v.product_id) ?? [];
          arr.push(v);
          activeVariantsByProduct.set(v.product_id, arr);
        }
      }

      const resolvedItems = [];
      let subtotal = 0;

      for (const item of rawItems) {
        if (!item || typeof item !== "object") {
          return json({ error: "Item inválido no pedido." }, 400);
        }
        const prod = prodMap.get(item.productId);
        if (!prod || !prod.is_active || !prod.is_available) {
          return json({ error: "Produto indisponível no cardápio." }, 400);
        }
        const rawQty = Number(item.quantity);
        if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 30) {
          return json({ error: `Quantidade inválida para ${prod.name}.` }, 400);
        }
        const qty = rawQty;
        const prodVariants = activeVariantsByProduct.get(prod.id) ?? [];
        let unitPrice = prod.base_price !== null && prod.base_price !== undefined ? Number(prod.base_price) : NaN;
        let variantName: string | null = null;
        let variantId: string | null = null;

        if (item.variantId) {
          const v = varMap.get(item.variantId);
          if (!v || v.product_id !== prod.id || !v.is_active || !v.is_available) {
            return json({ error: `Opção inválida ou indisponível para ${prod.name}.` }, 400);
          }
          unitPrice = Number(v.price);
          variantName = v.name;
          variantId = v.id;
        } else if (prod.base_price === null || prod.base_price === undefined || prodVariants.length > 0) {
          return json({ error: `Selecione o tamanho/opção obrigatória para ${prod.name}.` }, 400);
        }

        if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
          return json({ error: `Preço inválido para ${prod.name}.` }, 400);
        }

        const lineTotal = roundMoney(unitPrice * qty);
        subtotal = roundMoney(subtotal + lineTotal);
        resolvedItems.push({
          product_id: prod.id,
          variant_id: variantId,
          product_name: prod.name,
          variant_name: variantName,
          quantity: qty,
          unit_price: unitPrice,
          line_total: lineTotal,
          item_notes: String(item.notes ?? "").trim().slice(0, 250) || null,
        });
      }

      const deliveryFee = deliveryType === "delivery" ? Number(pubSettings?.delivery_fee ?? 0) : 0;
      const total = roundMoney(subtotal + deliveryFee);
      let changeFor: number | null = null;
      if (paymentMethod === "cash" && body.changeFor !== null && body.changeFor !== undefined && String(body.changeFor).trim() !== "") {
        const parsedChange = Number(String(body.changeFor).replace(",", "."));
        if (!Number.isFinite(parsedChange) || parsedChange < total || parsedChange > 10_000) {
          return json({ error: "Valor de troco inválido (precisa ser maior ou igual ao total)." }, 400);
        }
        changeFor = roundMoney(parsedChange);
      }

      const { data: createdOrder, error: insErr } = await db
        .from("orders")
        .insert({
          idempotency_key: `manual-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
          customer_name: customerName,
          customer_phone: customerPhone,
          delivery_type: deliveryType,
          delivery_address: deliveryAddress,
          address_complement: String(body.addressComplement ?? "").trim().slice(0, 120) || null,
          neighborhood: String(body.neighborhood ?? "").trim().slice(0, 80) || null,
          reference_point: String(body.referencePoint ?? "").trim().slice(0, 140) || null,
          payment_method: paymentMethod,
          change_for: changeFor,
          customer_notes: String(body.customerNotes ?? "").trim().slice(0, 300) || null,
          subtotal,
          delivery_fee: deliveryFee,
          total,
          status: "confirmed",
        })
        .select("*")
        .single();

      if (insErr || !createdOrder) {
        console.error("orders/manual insert error:", insErr);
        return json({ error: "Não foi possível registrar o pedido manual." }, 500);
      }

      const { error: itemsInsErr } = await db.from("order_items").insert(
        resolvedItems.map((it) => ({ ...it, order_id: createdOrder.id }))
      );
      if (itemsInsErr) {
        console.error("orders/manual items insert error — rolling back order:", itemsInsErr);
        await db.from("orders").delete().eq("id", createdOrder.id);
        return json({ error: "Não foi possível salvar os itens do pedido manual." }, 500);
      }

      await db.from("order_status_history").insert({
        order_id: createdOrder.id,
        old_status: null,
        new_status: "confirmed",
        note: `Pedido manual registrado no painel por ${auth.actor!.name}`,
        changed_by: auth.actor!.name,
      });

      const kitchenDispatched = await dispatchOrderToKitchenIfNeeded(createdOrder.id, auth.actor!.name);

      const notificationSummary = await processOrderCustomerNotifications(
        db,
        sendCustomerNotificationText,
        {
          orderId: createdOrder.id,
          limit: 3,
          workerId: "martins-admin-manual-order",
        }
      );

      await writeAudit(
        auth.actor!,
        "order",
        "Pedido manual registrado",
        "Pedidos",
        `#${createdOrder.order_number}`,
        null,
        `Total R$ ${formatMoneyBR(total)} (${paymentMethod === "pix" ? "Pix" : "Dinheiro"})`
      );

      return json({
        ok: true,
        order_id: createdOrder.id,
        order_number: createdOrder.order_number,
        kitchen_dispatched: kitchenDispatched,
        notifications: notificationSummary,
      });
    }

    if (req.method === "POST" && res0 === "whatsapp" && res1 === "control") {
      const auth = await requireAdmin(req, ["owner", "manager", "attendant"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 8_192);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const convId = String(body.conversation_id ?? "").trim();
      const status = String(body.status ?? "");
      if (!UUID_RE.test(convId) || !["bot_active", "human_active", "closed"].includes(status)) {
        return json({ error: "Dados inválidos para atualizar a conversa." }, 400);
      }
      const { data: conv } = await db
        .from("whatsapp_conversations")
        .select("*")
        .eq("id", convId)
        .maybeSingle();
      if (!conv) return json({ error: "Conversa não encontrada." }, 404);

      const nowIso = new Date().toISOString();
      const patch: Record<string, unknown> = { status };
      let logBody = "";
      if (status === "human_active") {
        patch.human_taken_at = nowIso;
        patch.human_taken_by = auth.actor!.name;
        logBody = `Conversa assumida por ${auth.actor!.name}. Assistente automático pausado.`;
      } else if (status === "bot_active") {
        patch.bot_resumed_at = nowIso;
        logBody = `Atendimento automático reativado por ${auth.actor!.name}.`;
      } else {
        patch.active_order_id = null;
        logBody = `Conversa encerrada por ${auth.actor!.name}.`;
      }

      const { error: updErr } = await db
        .from("whatsapp_conversations")
        .update(patch)
        .eq("id", convId);
      if (updErr) {
        console.error("whatsapp/control update error:", updErr);
        return json({ error: "Não foi possível atualizar a conversa." }, 500);
      }
      await db.from("whatsapp_messages").insert({
        conversation_id: convId,
        direction: "outbound",
        actor: "system",
        message_type: "system_event",
        body: logBody,
        delivery_status: "sent",
        metadata: { actor_name: auth.actor!.name },
      });
      await writeAudit(
        auth.actor!,
        "assistant",
        "Atendimento da conversa atualizado",
        "Conversas WhatsApp",
        conv.customer_phone,
        conv.status,
        status
      );
      return json({ ok: true, status });
    }

    if (req.method === "POST" && res0 === "whatsapp" && res1 === "send") {
      const auth = await requireAdmin(req, ["owner", "manager", "attendant"]);
      if (auth.error) return auth.error;
      const rl = await enforceAdminRateLimit(`admin_wa_send:${auth.actor!.userId}`, 20, 60);
      if (rl) return rl;
      const parsedBody = await readJsonBody(req, 16_384);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const convId = String(body.conversation_id ?? "").trim();
      const text = String(body.body ?? "").trim();
      if (!UUID_RE.test(convId) || !text) {
        return json({ error: "Selecione uma conversa e digite uma mensagem para enviar." }, 400);
      }
      if (text.length > 4000) {
        return json({ error: "A mensagem excede o limite de 4.000 caracteres." }, 400);
      }

      const { data: conv } = await db
        .from("whatsapp_conversations")
        .select("*")
        .eq("id", convId)
        .maybeSingle();
      if (!conv) return json({ error: "Conversa não encontrada." }, 404);

      const sendRes = await sendEvolutionText(conv.customer_phone, text);
      const nowIso = new Date().toISOString();
      await db.from("whatsapp_messages").insert({
        conversation_id: convId,
        order_id: conv.active_order_id ?? null,
        direction: "outbound",
        actor: "human",
        message_type: "text",
        body: text,
        provider_message_id: sendRes.providerMessageId,
        delivery_status: sendRes.ok ? "sent" : "failed",
        metadata: {
          sent_via: "martins-admin",
          actor_name: auth.actor!.name,
          ...(sendRes.error ? { send_error: "Falha no envio" } : {}),
        },
      });
      await db
        .from("whatsapp_conversations")
        .update({
          status: "human_active",
          human_taken_at: nowIso,
          human_taken_by: auth.actor!.name,
          last_message_at: nowIso,
        })
        .eq("id", convId);

      if (!sendRes.ok) {
        console.error("whatsapp/send failed:", sendRes.error);
        return json(
          { ok: false, error: "Não foi possível enviar a mensagem no WhatsApp. Verifique a conexão." },
          502
        );
      }
      return json({ ok: true, provider_message_id: sendRes.providerMessageId });
    }

    if (res0 === "categories") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      if (req.method === "POST") {
        const parsedBody = await readJsonBody(req, 16_384);
        if (!parsedBody.ok) return parsedBody.response;
        const body = parsedBody.body;

        const name = String(body.name ?? "").trim().slice(0, 80);
        const slug = String(body.slug ?? "").trim().toLowerCase().slice(0, 80);
        if (!name || !slug || !/^[a-z0-9-]+$/.test(slug)) {
          return json({ error: "Informe nome e slug válidos para a categoria." }, 400);
        }
        const imgCheck = sanitizeImagePath(body.imagePath);
        if (!imgCheck.valid) {
          return json({ error: "Caminho de imagem inválido." }, 400);
        }

        const { data, error } = await db
          .from("categories")
          .insert({
            name,
            slug,
            description: body.description ? String(body.description).trim().slice(0, 300) : null,
            image_path: imgCheck.value,
            display_order: Math.max(0, Math.min(999, Math.round(Number(body.displayOrder ?? 1)) || 1)),
            is_active: body.isActive !== false,
          })
          .select("*")
          .single();
        if (error) {
          console.error("categories POST error:", error);
          return json({ error: "Não foi possível criar a categoria." }, 400);
        }
        await writeAudit(auth.actor!, "price", "Categoria criada", "Categorias", data.name, null, data.name);
        return json({ ok: true, category: data });
      }
      if (req.method === "PUT" && res1) {
        if (!UUID_RE.test(res1)) return json({ error: "Identificador de categoria inválido." }, 400);
        const parsedBody = await readJsonBody(req, 16_384);
        if (!parsedBody.ok) return parsedBody.response;
        const body = parsedBody.body;

        const name = String(body.name ?? "").trim().slice(0, 80);
        if (!name) return json({ error: "Informe o nome da categoria." }, 400);

        const { data: prevCat } = await db.from("categories").select("name").eq("id", res1).maybeSingle();
        if (!prevCat) return json({ error: "Categoria não encontrada." }, 404);

        const { data, error } = await db
          .from("categories")
          .update({
            name,
            description: body.description ? String(body.description).trim().slice(0, 300) : null,
            display_order: Math.max(0, Math.min(999, Math.round(Number(body.displayOrder ?? 1)) || 1)),
            is_active: body.isActive !== false,
          })
          .eq("id", res1)
          .select("*")
          .single();
        if (error) {
          console.error("categories PUT error:", error);
          return json({ error: "Não foi possível atualizar a categoria." }, 400);
        }
        await writeAudit(auth.actor!, "price", "Categoria atualizada", "Categorias", data.name, prevCat.name, data.name);
        return json({ ok: true, category: data });
      }
      if (req.method === "DELETE" && res1) {
        if (!UUID_RE.test(res1)) return json({ error: "Identificador de categoria inválido." }, 400);
        const { data: prevCat } = await db.from("categories").select("name").eq("id", res1).maybeSingle();
        if (!prevCat) return json({ error: "Categoria não encontrada." }, 404);

        const { error } = await db.from("categories").delete().eq("id", res1);
        if (error) {
          console.error("categories DELETE error:", error);
          return json({ error: "Não foi possível excluir a categoria. Verifique se não há produtos vinculados." }, 400);
        }
        await writeAudit(auth.actor!, "price", "Categoria excluída", "Categorias", prevCat.name, prevCat.name, "Excluída");
        return json({ ok: true });
      }
    }

    if (res0 === "products") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      if (req.method === "PATCH" && res1 && res2 === "availability") {
        if (!UUID_RE.test(res1)) return json({ error: "Identificador de produto inválido." }, 400);
        const { data: curr } = await db
          .from("products")
          .select("name,slug,is_available")
          .eq("id", res1)
          .maybeSingle();
        if (!curr) return json({ error: "Produto não encontrado." }, 404);

        const nextAvail = !Boolean(curr.is_available);
        const { error } = await db
          .from("products")
          .update({ is_available: nextAvail })
          .eq("id", res1);
        if (error) {
          console.error("products availability error:", error);
          return json({ error: "Não foi possível alterar a disponibilidade do produto." }, 500);
        }
        await writeAudit(
          auth.actor!,
          "price",
          `Disponibilidade alterada — ${curr.name}`,
          "Cardápio",
          curr.name,
          curr.is_available ? "Disponível" : "Pausado",
          nextAvail ? "Disponível" : "Pausado"
        );
        return json({ ok: true, is_available: nextAvail });
      }
      if (req.method === "POST") {
        const parsedBody = await readJsonBody(req, 16_384);
        if (!parsedBody.ok) return parsedBody.response;
        const body = parsedBody.body;

        const name = String(body.name ?? "").trim().slice(0, 120);
        const slug = String(body.slug ?? "").trim().toLowerCase().slice(0, 120);
        const categoryId = String(body.categoryId ?? "").trim();
        if (!name || !slug || !/^[a-z0-9-]+$/.test(slug) || !UUID_RE.test(categoryId)) {
          return json({ error: "Informe nome, slug e categoria válidos para o produto." }, 400);
        }
        let basePrice: number | null = null;
        if (body.basePrice !== null && body.basePrice !== undefined && String(body.basePrice).trim() !== "") {
          const parsed = Number(body.basePrice);
          if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50_000) {
            return json({ error: "Preço base inválido." }, 400);
          }
          basePrice = roundMoney(parsed);
        }
        const imgCheck = sanitizeImagePath(body.imagePath);
        if (!imgCheck.valid) {
          return json({ error: "Caminho de imagem inválido." }, 400);
        }

        const { data, error } = await db
          .from("products")
          .insert({
            category_id: categoryId,
            name,
            slug,
            description: String(body.description ?? "").trim().slice(0, 600) || null,
            base_price: basePrice,
            image_path: imgCheck.value,
            is_available: body.isAvailable !== false,
            is_active: true,
            display_order: Math.max(0, Math.min(999, Math.round(Number(body.displayOrder ?? 1)) || 1)),
            preparation_time_minutes:
              body.preparationTimeMinutes !== null && body.preparationTimeMinutes !== undefined
                ? Math.max(0, Math.min(240, Math.round(Number(body.preparationTimeMinutes)) || 0))
                : null,
          })
          .select("*")
          .single();
        if (error) {
          console.error("products POST error:", error);
          return json({ error: "Não foi possível cadastrar o produto." }, 400);
        }
        await writeAudit(auth.actor!, "price", `Produto criado — ${data.name}`, "Cardápio", data.name, null, data.base_price !== null ? `R$ ${formatMoneyBR(data.base_price)}` : "Por tamanho");
        return json({ ok: true, product: data });
      }
      if (req.method === "PUT" && res1) {
        if (!UUID_RE.test(res1)) return json({ error: "Identificador de produto inválido." }, 400);
        const parsedBody = await readJsonBody(req, 16_384);
        if (!parsedBody.ok) return parsedBody.response;
        const body = parsedBody.body;

        const { data: prev } = await db
          .from("products")
          .select("name,slug,base_price")
          .eq("id", res1)
          .maybeSingle();
        if (!prev) return json({ error: "Produto não encontrado." }, 404);

        const name = String(body.name ?? "").trim().slice(0, 120);
        const categoryId = String(body.categoryId ?? "").trim();
        if (!name || !UUID_RE.test(categoryId)) {
          return json({ error: "Informe nome e categoria válidos para o produto." }, 400);
        }
        let basePrice: number | null = null;
        if (body.basePrice !== null && body.basePrice !== undefined && String(body.basePrice).trim() !== "") {
          const parsed = Number(body.basePrice);
          if (!Number.isFinite(parsed) || parsed < 0 || parsed > 50_000) {
            return json({ error: "Preço base inválido." }, 400);
          }
          basePrice = roundMoney(parsed);
        }
        let imagePatch: Record<string, unknown> = {};
        if (body.imagePath !== undefined) {
          const imgCheck = sanitizeImagePath(body.imagePath);
          if (!imgCheck.valid) {
            return json({ error: "Caminho de imagem inválido." }, 400);
          }
          imagePatch = { image_path: imgCheck.value };
        }

        const { data, error } = await db
          .from("products")
          .update({
            category_id: categoryId,
            name,
            description: String(body.description ?? "").trim().slice(0, 600) || null,
            base_price: basePrice,
            ...imagePatch,
            is_available: body.isAvailable !== false,
            display_order: Math.max(0, Math.min(999, Math.round(Number(body.displayOrder ?? 1)) || 1)),
          })
          .eq("id", res1)
          .select("*")
          .single();
        if (error) {
          console.error("products PUT error:", error);
          return json({ error: "Não foi possível atualizar o produto." }, 400);
        }
        await writeAudit(
          auth.actor!,
          "price",
          `Produto editado — ${data.name}`,
          "Cardápio",
          data.name,
          prev.base_price !== null ? `R$ ${formatMoneyBR(prev.base_price)}` : null,
          data.base_price !== null ? `R$ ${formatMoneyBR(data.base_price)}` : "Por tamanho"
        );
        return json({ ok: true, product: data });
      }
      if (req.method === "DELETE" && res1) {
        if (!UUID_RE.test(res1)) return json({ error: "Identificador de produto inválido." }, 400);
        const { data: prev } = await db.from("products").select("name").eq("id", res1).maybeSingle();
        if (!prev) return json({ error: "Produto não encontrado." }, 404);

        const { error } = await db.from("products").update({ is_active: false, is_available: false }).eq("id", res1);
        if (error) {
          console.error("products DELETE error:", error);
          return json({ error: "Não foi possível remover o produto." }, 500);
        }
        await writeAudit(auth.actor!, "price", "Produto removido do cardápio", "Cardápio", prev.name, "Ativo", "Removido");
        return json({ ok: true });
      }
    }

    if (res0 === "inventory" && res1 === "items") {
      const ALLOWED_STOCK_UNITS = new Set(["un", "kg", "g", "L", "ml", "cx", "pct"]);

      if (!res2 && req.method === "POST") {
        const auth = await requireAdmin(req, ["owner", "manager"]);
        if (auth.error) return auth.error;
        const parsedBody = await readJsonBody(req, 16_384);
        if (!parsedBody.ok) return parsedBody.response;
        const body = parsedBody.body;

        const name = String(body.name ?? "").trim().slice(0, 120);
        const unit = String(body.unit || "un").trim();
        const currentQuantity = Number(body.currentQuantity ?? 0);
        const minimumQuantity = Number(body.minimumQuantity ?? 0);
        const unitCost = Number(body.unitCost ?? 0);
        if (!name) return json({ error: "Informe o nome do insumo." }, 400);
        if (!ALLOWED_STOCK_UNITS.has(unit)) {
          return json({ error: "Unidade de medida inválida." }, 400);
        }
        if (
          !Number.isFinite(currentQuantity) ||
          currentQuantity < 0 ||
          currentQuantity > 1_000_000 ||
          !Number.isFinite(minimumQuantity) ||
          minimumQuantity < 0 ||
          minimumQuantity > 1_000_000 ||
          !Number.isFinite(unitCost) ||
          unitCost < 0 ||
          unitCost > 1_000_000
        ) {
          return json({ error: "Quantidades e custo unitário devem ser valores numéricos válidos." }, 400);
        }

        const { data, error } = await db
          .from("inventory_items")
          .insert({
            name,
            description: String(body.description ?? "").trim().slice(0, 300),
            unit,
            current_quantity: roundMoney(currentQuantity),
            minimum_quantity: roundMoney(minimumQuantity),
            unit_cost: roundMoney(unitCost),
            supplier: String(body.supplier ?? "").trim().slice(0, 120),
            is_active: body.active !== false,
          })
          .select("*")
          .single();
        if (error) {
          console.error("inventory/items POST error:", error);
          return json({ error: "Não foi possível cadastrar o insumo." }, 400);
        }
        await writeAudit(
          auth.actor!,
          "inventory",
          `Insumo cadastrado — ${data.name}`,
          "Estoque",
          data.name,
          null,
          `${data.current_quantity} ${data.unit}`
        );
        return json({ ok: true, item: data });
      }

      if (res2 && !res3 && req.method === "PUT") {
        const auth = await requireAdmin(req, ["owner", "manager"]);
        if (auth.error) return auth.error;
        if (!UUID_RE.test(res2)) {
          return json({ error: "Identificador de insumo inválido." }, 400);
        }
        const parsedBody = await readJsonBody(req, 16_384);
        if (!parsedBody.ok) return parsedBody.response;
        const body = parsedBody.body;

        const name = String(body.name ?? "").trim().slice(0, 120);
        const unit = String(body.unit || "un").trim();
        const currentQuantity = Number(body.currentQuantity ?? 0);
        const minimumQuantity = Number(body.minimumQuantity ?? 0);
        const unitCost = Number(body.unitCost ?? 0);
        if (!name) return json({ error: "Informe o nome do insumo." }, 400);
        if (!ALLOWED_STOCK_UNITS.has(unit)) {
          return json({ error: "Unidade de medida inválida." }, 400);
        }
        if (
          !Number.isFinite(currentQuantity) ||
          currentQuantity < 0 ||
          currentQuantity > 1_000_000 ||
          !Number.isFinite(minimumQuantity) ||
          minimumQuantity < 0 ||
          minimumQuantity > 1_000_000 ||
          !Number.isFinite(unitCost) ||
          unitCost < 0 ||
          unitCost > 1_000_000
        ) {
          return json({ error: "Quantidades e custo unitário devem ser valores numéricos válidos." }, 400);
        }

        const { data: prev } = await db
          .from("inventory_items")
          .select("id,name,unit,current_quantity,minimum_quantity,unit_cost,is_active")
          .eq("id", res2)
          .maybeSingle();
        if (!prev) return json({ error: "Insumo não encontrado." }, 404);

        const nowIso = new Date().toISOString();
        const { data, error } = await db
          .from("inventory_items")
          .update({
            name,
            description: String(body.description ?? "").trim().slice(0, 300),
            unit,
            current_quantity: roundMoney(currentQuantity),
            minimum_quantity: roundMoney(minimumQuantity),
            unit_cost: roundMoney(unitCost),
            supplier: String(body.supplier ?? "").trim().slice(0, 120),
            is_active: body.active !== false,
            updated_at: nowIso,
          })
          .eq("id", res2)
          .select("*")
          .single();
        if (error) {
          console.error("inventory/items PUT error:", error);
          return json({ error: "Não foi possível atualizar o insumo." }, 400);
        }

        // Mantém nome/unidade sincronizados nas fichas técnicas que referenciam este insumo
        if (prev.name !== data.name || prev.unit !== data.unit) {
          const { data: recipes } = await db
            .from("product_recipes")
            .select("id,ingredients");
          for (const rec of recipes ?? []) {
            if (!Array.isArray(rec.ingredients)) continue;
            let changed = false;
            const nextIngs = rec.ingredients.map((ing: any) => {
              if (ing && ing.itemId === res2) {
                changed = true;
                return { ...ing, itemName: data.name, unit: data.unit };
              }
              return ing;
            });
            if (changed) {
              await db
                .from("product_recipes")
                .update({ ingredients: nextIngs, updated_at: nowIso })
                .eq("id", rec.id);
            }
          }
        }

        await writeAudit(
          auth.actor!,
          "inventory",
          `Insumo editado — ${data.name}`,
          "Estoque",
          data.name,
          `${prev.name} • ${prev.current_quantity} ${prev.unit} • R$ ${formatMoneyBR(prev.unit_cost)}`,
          `${data.name} • ${data.current_quantity} ${data.unit} • R$ ${formatMoneyBR(data.unit_cost)}`
        );
        return json({ ok: true, item: data });
      }

      if (res2 && !res3 && req.method === "DELETE") {
        const auth = await requireAdmin(req, ["owner"]);
        if (auth.error) return auth.error;
        if (!UUID_RE.test(res2)) {
          return json({ error: "Identificador de insumo inválido." }, 400);
        }

        const { data: prev } = await db
          .from("inventory_items")
          .select("id,name,unit,current_quantity")
          .eq("id", res2)
          .maybeSingle();
        if (!prev) return json({ error: "Insumo não encontrado." }, 404);

        // Remove referências órfãs do insumo excluído em fichas técnicas
        const { data: recipes } = await db
          .from("product_recipes")
          .select("id,ingredients");
        const nowIso = new Date().toISOString();
        for (const rec of recipes ?? []) {
          if (!Array.isArray(rec.ingredients)) continue;
          const filtered = rec.ingredients.filter((ing: any) => ing?.itemId !== res2);
          if (filtered.length !== rec.ingredients.length) {
            await db
              .from("product_recipes")
              .update({ ingredients: filtered, updated_at: nowIso })
              .eq("id", rec.id);
          }
        }

        const { error } = await db.from("inventory_items").delete().eq("id", res2);
        if (error) {
          console.error("inventory/items DELETE error:", error);
          return json({ error: "Não foi possível excluir o insumo." }, 500);
        }

        await writeAudit(
          auth.actor!,
          "inventory",
          `Insumo excluído — ${prev.name}`,
          "Estoque",
          prev.name,
          `${prev.current_quantity} ${prev.unit}`,
          "Excluído"
        );
        return json({ ok: true, deleted_id: res2 });
      }
    }

    if (res0 === "inventory" && res1 === "movements" && req.method === "POST") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 8_192);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const itemId = String(body.itemId ?? "").trim();
      if (!UUID_RE.test(itemId)) {
        return json({ error: "Identificador de insumo inválido." }, 400);
      }
      const qty = Number(body.quantity ?? 0);
      const type = String(body.type ?? "entry").trim();
      if (!["entry", "exit", "loss", "waste", "adjustment", "inventory"].includes(type)) {
        return json({ error: "Tipo de movimentação inválido." }, 400);
      }
      if (!Number.isFinite(qty) || (type !== "adjustment" && type !== "inventory" && qty <= 0) || qty < 0) {
        return json({ error: "Quantidade inválida." }, 400);
      }

      const { data: moveRes, error: moveErr } = await db.rpc("apply_inventory_movement", {
        p_item_id: itemId,
        p_type: type,
        p_quantity: qty,
        p_reason: String(body.reason ?? "").trim().slice(0, 250) || "Movimentação registrada",
        p_actor_name: auth.actor!.name,
      });

      if (moveErr || !moveRes?.ok) {
        if (moveErr?.code === "P0001") {
          return json({ error: "Insumo não encontrado." }, 404);
        }
        if (moveErr?.code === "22023") {
          return json({ error: moveErr.message }, 400);
        }
        console.error("apply_inventory_movement RPC error:", moveErr);
        return json({ error: "Não foi possível registrar a movimentação de estoque." }, 500);
      }

      await writeAudit(
        auth.actor!,
        "inventory",
        `Movimentação de estoque — ${moveRes.item_name}`,
        "Estoque",
        String(moveRes.item_name ?? itemId),
        `${moveRes.previous_quantity} ${moveRes.unit}`,
        `${moveRes.new_quantity} ${moveRes.unit}`
      );
      return json({ ok: true, current_quantity: Number(moveRes.new_quantity) });
    }

    if (res0 === "finance" && res1 === "transactions" && req.method === "POST") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 16_384);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const type = String(body.type ?? "").trim();
      const entryDate = String(body.date ?? "").trim();
      const category = String(body.category ?? "").trim().slice(0, 80);
      const description = String(body.description ?? "").trim().slice(0, 250);
      const amount = Number(body.amount ?? 0);
      const paymentMethod = String(body.paymentMethod ?? "").trim();
      const status = String(body.status ?? "paid").trim();

      if (type !== "income" && type !== "expense") {
        return json({ error: "Tipo de lançamento inválido." }, 400);
      }
      if (!ISO_DATE_RE.test(entryDate)) {
        return json({ error: "Data de lançamento inválida (use AAAA-MM-DD)." }, 400);
      }
      if (!category) {
        return json({ error: "Informe a categoria do lançamento." }, 400);
      }
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
        return json({ error: "Valor do lançamento inválido." }, 400);
      }
      if (!["pix", "cash", "card", "transfer", "other"].includes(paymentMethod)) {
        return json({ error: "Forma de pagamento inválida." }, 400);
      }
      if (!["paid", "pending", "cancelled"].includes(status)) {
        return json({ error: "Status do lançamento inválido." }, 400);
      }

      const { data, error } = await db
        .from("financial_transactions")
        .insert({
          type,
          entry_date: entryDate,
          category,
          description,
          amount: roundMoney(amount),
          payment_method: paymentMethod,
          status,
          created_by: auth.actor!.name,
        })
        .select("*")
        .single();
      if (error) {
        console.error("finance/transactions POST error:", error);
        return json({ error: "Não foi possível registrar o lançamento financeiro." }, 400);
      }
      await writeAudit(auth.actor!, "finance", data.type === "income" ? "Entrada registrada" : "Despesa registrada", "Financeiro", data.category, null, `${data.category} R$ ${formatMoneyBR(data.amount)}`);
      return json({ ok: true, transaction: data });
    }

    if (res0 === "finance" && res1 === "closings" && req.method === "POST") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 8_192);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const closingDate = String(body.date ?? "").trim();
      if (!ISO_DATE_RE.test(closingDate)) {
        return json({ error: "Data de fechamento inválida (use AAAA-MM-DD)." }, 400);
      }
      const rawDivergence = Number(body.divergence ?? 0);
      if (!Number.isFinite(rawDivergence) || Math.abs(rawDivergence) > 100_000) {
        return json({ error: "Valor de divergência inválido." }, 400);
      }

      const dayStartIso = `${closingDate}T00:00:00-03:00`;
      const dayEndIso = `${closingDate}T23:59:59.999-03:00`;
      const [{ data: dayOrders }, { data: dayTx }] = await Promise.all([
        db
          .from("orders")
          .select("status,subtotal,delivery_fee,total,payment_method")
          .gte("created_at", dayStartIso)
          .lte("created_at", dayEndIso),
        db
          .from("financial_transactions")
          .select("type,status,amount,payment_method")
          .eq("entry_date", closingDate),
      ]);

      const validOrders = (dayOrders ?? []).filter((o: any) => o.status !== "cancelled");
      const cancelledOrders = (dayOrders ?? []).filter((o: any) => o.status === "cancelled");
      const grossSales = roundMoney(
        validOrders.reduce((acc: number, o: any) => acc + Number(o.total ?? 0), 0)
      );
      const discounts = 0;
      const netRevenue = roundMoney(grossSales - discounts);

      const paidIncome = (dayTx ?? []).filter((t: any) => t.type === "income" && t.status === "paid");
      const paidExpenses = (dayTx ?? []).filter((t: any) => t.type === "expense" && t.status === "paid");
      const txPix = roundMoney(
        paidIncome.filter((t: any) => t.payment_method === "pix").reduce((acc: number, t: any) => acc + Number(t.amount ?? 0), 0)
      );
      const txCash = roundMoney(
        paidIncome.filter((t: any) => t.payment_method === "cash").reduce((acc: number, t: any) => acc + Number(t.amount ?? 0), 0)
      );
      const ordersPix = roundMoney(
        validOrders.filter((o: any) => o.payment_method === "pix").reduce((acc: number, o: any) => acc + Number(o.total ?? 0), 0)
      );
      const ordersCash = roundMoney(
        validOrders.filter((o: any) => o.payment_method === "cash").reduce((acc: number, o: any) => acc + Number(o.total ?? 0), 0)
      );
      const receivedPix = txPix > 0 ? txPix : ordersPix;
      const receivedCash = txCash > 0 ? txCash : ordersCash;
      const expenses = roundMoney(
        paidExpenses.reduce((acc: number, t: any) => acc + Number(t.amount ?? 0), 0)
      );

      const { data, error } = await db
        .from("daily_closings")
        .insert({
          closing_date: closingDate,
          total_orders: validOrders.length,
          cancelled_orders: cancelledOrders.length,
          gross_sales: grossSales,
          discounts,
          net_revenue: netRevenue,
          received_cash: receivedCash,
          received_pix: receivedPix,
          expenses,
          divergence: roundMoney(rawDivergence),
          notes: String(body.notes ?? "").trim().slice(0, 500),
          closed_by: auth.actor!.name,
        })
        .select("*")
        .single();
      if (error) {
        console.error("finance/closings POST error:", error);
        return json({ error: "Não foi possível salvar o fechamento de caixa (verifique se esta data já foi fechada)." }, 400);
      }
      await writeAudit(auth.actor!, "finance", `Fechamento de caixa (${data.closing_date})`, "Fechamento de Caixa", data.closing_date, null, `Líquido R$ ${formatMoneyBR(data.net_revenue)}`);
      return json({ ok: true, closing: data });
    }

    if (res0 === "team" && !res1 && req.method === "POST") {
      const auth = await requireAdmin(req, ["owner"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 8_192);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const name = String(body.name ?? "").trim().slice(0, 120);
      const email = String(body.email ?? "").trim().toLowerCase();
      const rawPhone = String(body.phone ?? "").trim();
      const phoneDigits = rawPhone.replace(/\D/g, "");
      if (rawPhone && (phoneDigits.length < 10 || phoneDigits.length > 15)) {
        return json({ error: "Informe um telefone com DDD válido ou deixe o campo em branco." }, 400);
      }
      const phone = phoneDigits ? normalizePhone(rawPhone) : null;
      const password = String(body.password ?? "");
      if (!VALID_ROLES.includes(body.role as AdminRole)) {
        return json({ error: "Função/cargo inválido para o funcionário." }, 400);
      }
      const role = body.role as AdminRole;

      if (!name || !email || !EMAIL_RE.test(email)) {
        return json({ error: "Informe um nome e um e-mail válidos." }, 400);
      }
      if (password.length < 8 || password.length > 128) {
        return json({ error: "A senha inicial precisa ter entre 8 e 128 caracteres." }, 400);
      }

      const { data: existingProfile } = await db
        .from("admin_profiles")
        .select("id")
        .eq("email", email)
        .maybeSingle();
      if (existingProfile) {
        return json({ error: "Já existe um funcionário cadastrado com este e-mail." }, 409);
      }

      const { data: authCreated, error: authErr } = await db.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: {
          role,
          display_name: name,
        },
      });

      if (authErr || !authCreated?.user) {
        const msg = (authErr?.message ?? "").toLowerCase();
        if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
          return json({ error: "Este e-mail já está em uso por outra conta." }, 409);
        }
        return json({ error: "Não foi possível criar o acesso deste funcionário." }, 400);
      }

      const { data: profile, error: profErr } = await db
        .from("admin_profiles")
        .insert({
          auth_user_id: authCreated.user.id,
          name,
          email,
          phone,
          role,
          is_active: true,
        })
        .select("*")
        .single();

      if (profErr) {
        await db.auth.admin.deleteUser(authCreated.user.id).catch(() => {});
        return json({ error: "Não foi possível salvar o cadastro do funcionário." }, 400);
      }

      await writeAudit(
        auth.actor!,
        "permissions",
        `Funcionário cadastrado — ${profile.name}`,
        "Equipe",
        profile.name,
        null,
        profile.role
      );
      return json({ ok: true, member: profile });
    }

    if (res0 === "team" && res1 && !res2 && req.method === "PUT") {
      const auth = await requireAdmin(req, ["owner"]);
      if (auth.error) return auth.error;
      if (!UUID_RE.test(res1)) return json({ error: "Identificador de funcionário inválido." }, 400);
      const parsedBody = await readJsonBody(req, 8_192);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const { data: member, error: findErr } = await db
        .from("admin_profiles")
        .select("*")
        .eq("id", res1)
        .maybeSingle();
      if (findErr || !member) {
        return json({ error: "Funcionário não encontrado." }, 404);
      }

      const name = String(body.name ?? "").trim().slice(0, 120);
      const email = String(body.email ?? "").trim().toLowerCase();
      const rawPhone = String(body.phone ?? "").trim();
      const phoneDigits = rawPhone.replace(/\D/g, "");
      if (rawPhone && (phoneDigits.length < 10 || phoneDigits.length > 15)) {
        return json({ error: "Informe um telefone com DDD válido ou deixe o campo em branco." }, 400);
      }
      const phone = phoneDigits ? normalizePhone(rawPhone) : null;
      if (body.role !== undefined && !VALID_ROLES.includes(body.role as AdminRole)) {
        return json({ error: "Função/cargo inválido para o funcionário." }, 400);
      }
      const role = VALID_ROLES.includes(body.role as AdminRole)
        ? (body.role as AdminRole)
        : (member.role as AdminRole);
      const nextActive = typeof body.active === "boolean" ? body.active : Boolean(member.is_active);

      if (!name || !email || !EMAIL_RE.test(email)) {
        return json({ error: "Informe um nome e um e-mail válidos." }, 400);
      }

      const isSelf = Boolean(member.auth_user_id && member.auth_user_id === auth.actor!.userId);
      if (isSelf && role !== "owner") {
        return json({ error: "Você não pode alterar sua própria função de Proprietário." }, 400);
      }
      if (isSelf && !nextActive) {
        return json({ error: "Você não pode desativar o próprio acesso enquanto está conectado." }, 400);
      }

      if (member.role === "owner" && (role !== "owner" || !nextActive)) {
        const { count: otherActiveOwners } = await db
          .from("admin_profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "owner")
          .eq("is_active", true)
          .neq("id", member.id);
        if ((otherActiveOwners ?? 0) < 1) {
          return json({ error: "Mantenha pelo menos um Proprietário ativo no painel." }, 400);
        }
      }

      const currentEmail = String(member.email ?? "").trim().toLowerCase();
      if (email !== currentEmail) {
        const { data: dupProfile } = await db
          .from("admin_profiles")
          .select("id")
          .eq("email", email)
          .neq("id", member.id)
          .maybeSingle();
        if (dupProfile) {
          return json({ error: "Já existe outro funcionário cadastrado com este e-mail." }, 409);
        }
      }

      let prevAuthMeta: Record<string, unknown> | null = null;
      if (member.auth_user_id) {
        const { data: existingAuth } = await db.auth.admin.getUserById(member.auth_user_id);
        const existingAppMeta =
          existingAuth?.user?.app_metadata && typeof existingAuth.user.app_metadata === "object"
            ? existingAuth.user.app_metadata
            : {};
        prevAuthMeta = existingAppMeta;

        const authPatch: Record<string, unknown> = {
          app_metadata: {
            ...existingAppMeta,
            role,
            display_name: name,
          },
          ban_duration: nextActive ? "none" : "876000h",
        };
        if (email !== currentEmail) {
          authPatch.email = email;
          authPatch.email_confirm = true;
        }

        const { error: authUpdErr } = await db.auth.admin.updateUserById(
          member.auth_user_id,
          authPatch
        );
        if (authUpdErr) {
          const msg = (authUpdErr.message ?? "").toLowerCase();
          if (msg.includes("already") || msg.includes("exists") || msg.includes("registered") || msg.includes("duplicate")) {
            return json({ error: "Este e-mail já está em uso por outra conta." }, 409);
          }
          return json({ error: "Não foi possível atualizar os dados de login deste funcionário." }, 400);
        }
      }

      const { data: updated, error: profUpdErr } = await db
        .from("admin_profiles")
        .update({
          name,
          email,
          phone,
          role,
          is_active: nextActive,
          updated_at: new Date().toISOString(),
        })
        .eq("id", member.id)
        .select("*")
        .single();

      if (profUpdErr || !updated) {
        if (member.auth_user_id && prevAuthMeta) {
          await db.auth.admin
            .updateUserById(member.auth_user_id, {
              email: currentEmail,
              email_confirm: true,
              app_metadata: prevAuthMeta,
              ban_duration: member.is_active ? "none" : "876000h",
            })
            .catch(() => {});
        }
        return json({ error: "Não foi possível salvar as alterações do funcionário." }, 400);
      }

      await writeAudit(
        auth.actor!,
        "permissions",
        `Funcionário atualizado — ${updated.name}`,
        "Equipe",
        updated.name,
        `${member.name} <${member.email}> (${member.role}, ${member.is_active ? "Ativo" : "Desativado"})`,
        `${updated.name} <${updated.email}> (${updated.role}, ${updated.is_active ? "Ativo" : "Desativado"})`
      );
      return json({ ok: true, member: updated });
    }

    if (res0 === "team" && res1 && !res2 && req.method === "DELETE") {
      const auth = await requireAdmin(req, ["owner"]);
      if (auth.error) return auth.error;
      if (!UUID_RE.test(res1)) return json({ error: "Identificador de funcionário inválido." }, 400);

      const { data: member, error: findErr } = await db
        .from("admin_profiles")
        .select("*")
        .eq("id", res1)
        .maybeSingle();
      if (findErr || !member) {
        return json({ error: "Funcionário não encontrado." }, 404);
      }

      const isSelf = Boolean(member.auth_user_id && member.auth_user_id === auth.actor!.userId);
      if (isSelf) {
        return json({ error: "Você não pode excluir sua própria conta enquanto está conectado." }, 400);
      }

      if (member.role === "owner") {
        const { count: otherActiveOwners } = await db
          .from("admin_profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "owner")
          .eq("is_active", true)
          .neq("id", member.id);
        if ((otherActiveOwners ?? 0) < 1) {
          return json({ error: "Não é possível excluir o único Proprietário ativo do painel." }, 400);
        }
      }

      const { error: delProfErr } = await db
        .from("admin_profiles")
        .delete()
        .eq("id", member.id);
      if (delProfErr) {
        return json({ error: "Não foi possível excluir o cadastro do funcionário." }, 400);
      }

      if (member.auth_user_id) {
        const { error: delAuthErr } = await db.auth.admin.deleteUser(member.auth_user_id);
        if (delAuthErr) {
          const msg = (delAuthErr.message ?? "").toLowerCase();
          const isNotFound = msg.includes("not found") || delAuthErr.status === 404;
          if (!isNotFound) {
            console.error("Failed to delete auth user after profile removal:", delAuthErr);
          }
        }
      }

      await writeAudit(
        auth.actor!,
        "permissions",
        `Funcionário excluído — ${member.name}`,
        "Equipe",
        member.name,
        `${member.email} (${member.role})`,
        "Excluído"
      );
      return json({ ok: true, deleted_id: member.id });
    }

    if (res0 === "team" && res1 && res2 === "toggle" && req.method === "PATCH") {
      const auth = await requireAdmin(req, ["owner"]);
      if (auth.error) return auth.error;
      if (!UUID_RE.test(res1)) return json({ error: "Identificador de funcionário inválido." }, 400);

      const { data: member } = await db.from("admin_profiles").select("*").eq("id", res1).maybeSingle();
      if (!member) return json({ error: "Funcionário não encontrado." }, 404);

      const isSelf = Boolean(member.auth_user_id && member.auth_user_id === auth.actor!.userId);
      if (isSelf) {
        return json({ error: "Você não pode desativar o próprio acesso." }, 400);
      }

      const nextActive = !Boolean(member.is_active);
      if (member.role === "owner" && !nextActive) {
        const { count: otherActiveOwners } = await db
          .from("admin_profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "owner")
          .eq("is_active", true)
          .neq("id", member.id);
        if ((otherActiveOwners ?? 0) < 1) {
          return json({ error: "Não é possível desativar o único Proprietário ativo do painel." }, 400);
        }
      }

      const { error: profToggleErr } = await db
        .from("admin_profiles")
        .update({ is_active: nextActive, updated_at: new Date().toISOString() })
        .eq("id", res1);
      if (profToggleErr) {
        console.error("team/toggle profile update error:", profToggleErr);
        return json({ error: "Não foi possível alterar a situação do funcionário." }, 400);
      }

      if (member.auth_user_id) {
        const { error: authBanErr } = await db.auth.admin.updateUserById(member.auth_user_id, {
          ban_duration: nextActive ? "none" : "876000h",
        });
        if (authBanErr) {
          console.error("team/toggle auth ban error — rolling back profile:", authBanErr);
          await db
            .from("admin_profiles")
            .update({ is_active: Boolean(member.is_active), updated_at: new Date().toISOString() })
            .eq("id", res1);
          return json({ error: "Não foi possível sincronizar o bloqueio da conta de login." }, 502);
        }
      }

      await writeAudit(
        auth.actor!,
        "permissions",
        `Situação alterada — ${member.name}`,
        "Equipe",
        member.name,
        member.is_active ? "Ativo" : "Desativado",
        nextActive ? "Ativo" : "Desativado"
      );
      return json({ ok: true, is_active: nextActive });
    }

    if (res0 === "team" && res1 && res2 === "password" && req.method === "PATCH") {
      const auth = await requireAdmin(req, ["owner"]);
      if (auth.error) return auth.error;
      if (!UUID_RE.test(res1)) return json({ error: "Identificador de funcionário inválido." }, 400);
      const parsedBody = await readJsonBody(req, 4_096);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const newPassword = String(body.password ?? "");
      if (newPassword.length < 8 || newPassword.length > 128) {
        return json({ error: "A nova senha precisa ter entre 8 e 128 caracteres." }, 400);
      }

      const { data: member } = await db.from("admin_profiles").select("*").eq("id", res1).maybeSingle();
      if (!member) return json({ error: "Funcionário não encontrado." }, 404);
      if (!member.auth_user_id) {
        return json({ error: "Esta conta ainda não possui login vinculado." }, 400);
      }

      const { error: updErr } = await db.auth.admin.updateUserById(member.auth_user_id, {
        password: newPassword,
      });
      if (updErr) {
        return json({ error: "Não foi possível atualizar a senha agora." }, 400);
      }

      await writeAudit(
        auth.actor!,
        "permissions",
        `Senha redefinida — ${member.name}`,
        "Equipe",
        member.name,
        null,
        "Nova senha definida pelo proprietário"
      );
      return json({ ok: true });
    }

    if (res0 === "assistant" && res1 === "config" && req.method === "PUT") {
      const auth = await requireAdmin(req, ["owner", "manager"]);
      if (auth.error) return auth.error;
      const parsedBody = await readJsonBody(req, 65_536);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body;

      const safePatch: Record<string, unknown> = {};
      if (typeof body.enabled === "boolean") safePatch.enabled = body.enabled;
      if (typeof body.assistantName === "string") safePatch.assistant_name = body.assistantName.trim().slice(0, 80);
      if (typeof body.personality === "string") safePatch.personality = body.personality.trim().slice(0, 300);
      if (
        body.communicationStyle === "curto" ||
        body.communicationStyle === "equilibrado" ||
        body.communicationStyle === "detalhado"
      ) {
        safePatch.communication_style = body.communicationStyle;
      }
      if (typeof body.mainGoal === "string") safePatch.main_goal = body.mainGoal.trim().slice(0, 400);
      if (typeof body.instructions === "string") safePatch.instructions = body.instructions.trim().slice(0, 3000);
      if (typeof body.welcomeMessage === "string") safePatch.welcome_message = body.welcomeMessage.trim().slice(0, 500);
      if (typeof body.autoReplyEnabled === "boolean") safePatch.auto_reply_enabled = body.autoReplyEnabled;
      if (typeof body.allowHumanHandoff === "boolean") safePatch.allow_human_handoff = body.allowHumanHandoff;
      if (typeof body.autoPauseOnHumanReply === "boolean") safePatch.auto_pause_on_human_reply = body.autoPauseOnHumanReply;
      if (typeof body.allowAutoResume === "boolean") safePatch.allow_auto_resume = body.allowAutoResume;
      if (Array.isArray(body.handoffKeywords)) {
        safePatch.handoff_keywords = body.handoffKeywords
          .slice(0, 30)
          .map((k: unknown) => String(k ?? "").trim().slice(0, 60))
          .filter(Boolean);
      }
      if (typeof body.resumeCommand === "string") safePatch.resume_command = body.resumeCommand.trim().slice(0, 40);
      if (typeof body.closeCommand === "string") safePatch.close_command = body.closeCommand.trim().slice(0, 40);
      if (body.rules && typeof body.rules === "object" && !Array.isArray(body.rules)) {
        const allowedRuleKeys = [
          "bePoliteAndCordial",
          "useShortMessages",
          "avoidLongReplies",
          "useNaturalLanguage",
          "beObjectiveAndHelpful",
          "checkAvailableProducts",
          "informPricesCorrectly",
          "explainOptionsAndAddons",
          "guideToCatalogCheckout",
          "neverInventItemsOrPrices",
          "politelyAdmitUncertainty",
          "escalateUnknownToHuman",
          "handoffOnCustomerRequest",
          "handoffOnUnresolvedDoubt",
          "handoffOnOrderProblem",
          "handoffOnComplaint",
          "handoffOutsideRules",
        ];
        const cleanRules: Record<string, boolean> = {};
        for (const k of allowedRuleKeys) {
          if (typeof body.rules[k] === "boolean") cleanRules[k] = body.rules[k];
        }
        safePatch.rules = cleanRules;
      }
      if (Array.isArray(body.faqs)) {
        safePatch.faqs = body.faqs
          .slice(0, 50)
          .filter((f: unknown) => f && typeof f === "object")
          .map((f: any) => ({
            id: String(f.id ?? crypto.randomUUID()).slice(0, 64),
            question: String(f.question ?? "").trim().slice(0, 250),
            answer: String(f.answer ?? "").trim().slice(0, 500),
          }))
          .filter((f: { question: string; answer: string }) => f.question && f.answer);
      }
      if (body.orderStatusNotifications !== undefined) {
        const notifValidation = validateAndSanitizeNotificationSettings(
          body.orderStatusNotifications
        );
        if (!notifValidation.ok) {
          return json({ error: notifValidation.error }, 400);
        }
        safePatch.order_status_notifications = notifValidation.settings;
      }

      const { error } = await db.rpc("merge_assistant_config", { p_patch: safePatch });
      if (error) {
        console.error("assistant/config merge error:", error);
        return json({ error: "Não foi possível salvar as configurações do assistente." }, 500);
      }
      await writeAudit(
        auth.actor!,
        "assistant",
        "Configurações do assistente atualizadas",
        "Configurações do Assistente",
        "Lanchonete Martins",
        null,
        "Regras e preferências salvas"
      );
      return json({ ok: true });
    }

    return json({ error: "Ação não encontrada." }, 404);
  } catch (err) {
    console.error("martins-admin error:", err);
    return json({ error: "Ocorreu um erro interno. Tente novamente." }, 500);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: buildCorsHeaders(req) });
  }
  const res = await handleAdminRequest(req);
  return applyCorsAndSecurityHeaders(req, res);
});