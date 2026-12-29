// ============================================================================
// LANCHONETE MARTINS — Engine Backend de Notificações de Status (Transactional Outbox)
// Compartilhada pelas Edge Functions: martins-admin, martins-api, martins-assistant
// Zero custo de tokens LLM (templates determinísticos por variáveis validadas)
// ============================================================================

export type OrderNotificationEventType =
  | "order_received"
  | "order_preparing"
  | "order_dispatched"
  | "order_ready_for_pickup"
  | "order_completed";

export type OrderNotificationTemplateKey =
  | "order_received"
  | "order_preparing"
  | "order_dispatched"
  | "order_ready_for_pickup"
  | "order_completed_delivery"
  | "order_completed_pickup";

export type OrderNotificationStatus =
  | "pending"
  | "processing"
  | "sent"
  | "failed"
  | "skipped";

export interface OrderNotificationTemplates {
  order_received: string;
  order_preparing: string;
  order_dispatched: string;
  order_ready_for_pickup: string;
  order_completed_delivery: string;
  order_completed_pickup: string;
}

export interface OrderNotificationSettings {
  enabled: boolean;
  events: Record<OrderNotificationEventType, boolean>;
  templates: OrderNotificationTemplates;
}

export const ALLOWED_NOTIFICATION_VARIABLES = [
  "primeiro_nome",
  "nome_cliente",
  "numero_pedido",
  "nome_estabelecimento",
  "endereco_estabelecimento",
  "modalidade",
  "status_pedido",
] as const;

const ALLOWED_VAR_SET = new Set<string>(ALLOWED_NOTIFICATION_VARIABLES);

export const DEFAULT_ORDER_NOTIFICATION_TEMPLATES: OrderNotificationTemplates = {
  order_received: [
    "Olá, {primeiro_nome}! 😊",
    "",
    "Recebemos seu pedido *#{numero_pedido}* com sucesso! 📋",
    "",
    "Ele já está na fila da nossa cozinha e em breve começaremos o preparo.",
    "",
    "Vamos te avisar por aqui a cada atualização. 💛",
    "",
    "*{nome_estabelecimento}*",
  ].join("\n"),
  order_preparing: [
    "👨‍🍳 *Seu pedido já está sendo preparado!*",
    "",
    "{primeiro_nome}, nossa equipe já começou a preparar o seu pedido *#{numero_pedido}* com todo carinho. 😋",
    "",
    "Assim que estiver pronto, vamos te avisar por aqui!",
    "",
    "*{nome_estabelecimento}* 💛",
  ].join("\n"),
  order_dispatched: [
    "🛵 *Seu pedido saiu para entrega!*",
    "",
    "{primeiro_nome}, seu pedido *#{numero_pedido}* já está a caminho do seu endereço! 📍",
    "",
    "Fique de olho no celular e aguarde a chegada do entregador. 😊",
    "",
    "Bom apetite! 💛",
    "",
    "*{nome_estabelecimento}*",
  ].join("\n"),
  order_ready_for_pickup: [
    "✅ *Seu pedido está pronto para retirada!*",
    "",
    "{primeiro_nome}, seu pedido *#{numero_pedido}* já está prontinho, esperando por você! 😋",
    "",
    "Pode vir retirar no nosso balcão.",
    "",
    "📍 {endereco_estabelecimento}",
    "",
    "Estamos te esperando! 💛",
    "",
    "*{nome_estabelecimento}*",
  ].join("\n"),
  order_completed_delivery: [
    "💛 *Pedido entregue!*",
    "",
    "{primeiro_nome}, esperamos que você aproveite cada mordida do seu pedido *#{numero_pedido}*! 😋",
    "",
    "Muito obrigado pela preferência e pela confiança.",
    "",
    "Será um prazer atender você novamente! 🥰",
    "",
    "*{nome_estabelecimento}*",
  ].join("\n"),
  order_completed_pickup: [
    "💛 *Pedido retirado com sucesso!*",
    "",
    "{primeiro_nome}, muito obrigado por escolher a gente!",
    "",
    "Esperamos que você aproveite seu pedido *#{numero_pedido}*. 😋",
    "",
    "Volte sempre! 🥰",
    "",
    "*{nome_estabelecimento}*",
  ].join("\n"),
};

export const EVENT_RANK: Record<OrderNotificationEventType, number> = {
  order_received: 1,
  order_preparing: 2,
  order_dispatched: 3,
  order_ready_for_pickup: 3,
  order_completed: 4,
};

export const STATUS_RANK: Record<string, number> = {
  pending_confirmation: 0,
  confirmed: 1,
  preparing: 2,
  ready: 3,
  out_for_delivery: 3,
  delivered: 4,
  cancelled: 99,
};

const RETRY_BACKOFF_SECONDS = [30, 120, 300, 900];

export function getDefaultNotificationSettings(): OrderNotificationSettings {
  return {
    enabled: true,
    events: {
      order_received: true,
      order_preparing: true,
      order_dispatched: true,
      order_ready_for_pickup: true,
      order_completed: true,
    },
    templates: { ...DEFAULT_ORDER_NOTIFICATION_TEMPLATES },
  };
}

export function mergeNotificationSettings(raw: unknown): OrderNotificationSettings {
  const defaults = getDefaultNotificationSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaults;
  const obj = raw as Record<string, any>;
  const ev = obj.events && typeof obj.events === "object" ? obj.events : {};
  const tpl = obj.templates && typeof obj.templates === "object" ? obj.templates : {};
  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : defaults.enabled,
    events: {
      order_received: typeof ev.order_received === "boolean" ? ev.order_received : true,
      order_preparing: typeof ev.order_preparing === "boolean" ? ev.order_preparing : true,
      order_dispatched: typeof ev.order_dispatched === "boolean" ? ev.order_dispatched : true,
      order_ready_for_pickup:
        typeof ev.order_ready_for_pickup === "boolean" ? ev.order_ready_for_pickup : true,
      order_completed: typeof ev.order_completed === "boolean" ? ev.order_completed : true,
    },
    templates: {
      order_received:
        typeof tpl.order_received === "string" && tpl.order_received.trim()
          ? tpl.order_received.trim()
          : defaults.templates.order_received,
      order_preparing:
        typeof tpl.order_preparing === "string" && tpl.order_preparing.trim()
          ? tpl.order_preparing.trim()
          : defaults.templates.order_preparing,
      order_dispatched:
        typeof tpl.order_dispatched === "string" && tpl.order_dispatched.trim()
          ? tpl.order_dispatched.trim()
          : defaults.templates.order_dispatched,
      order_ready_for_pickup:
        typeof tpl.order_ready_for_pickup === "string" && tpl.order_ready_for_pickup.trim()
          ? tpl.order_ready_for_pickup.trim()
          : defaults.templates.order_ready_for_pickup,
      order_completed_delivery:
        typeof tpl.order_completed_delivery === "string" && tpl.order_completed_delivery.trim()
          ? tpl.order_completed_delivery.trim()
          : defaults.templates.order_completed_delivery,
      order_completed_pickup:
        typeof tpl.order_completed_pickup === "string" && tpl.order_completed_pickup.trim()
          ? tpl.order_completed_pickup.trim()
          : defaults.templates.order_completed_pickup,
    },
  };
}

export function validateNotificationTemplate(template: string): {
  valid: boolean;
  invalidVariables: string[];
  error: string | null;
} {
  const trimmed = String(template ?? "").trim();
  if (!trimmed) {
    return { valid: false, invalidVariables: [], error: "O texto da mensagem não pode ficar vazio." };
  }
  if (trimmed.length > 1500) {
    return {
      valid: false,
      invalidVariables: [],
      error: "O texto da mensagem excede o limite de 1.500 caracteres.",
    };
  }
  const invalid: string[] = [];
  const regex = /\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(trimmed)) !== null) {
    const key = match[1].trim();
    if (!ALLOWED_VAR_SET.has(key)) {
      invalid.push(`{${key}}`);
    }
  }
  if (invalid.length > 0) {
    const uniq = Array.from(new Set(invalid));
    return {
      valid: false,
      invalidVariables: uniq,
      error: `Variáveis não permitidas no texto: ${uniq.join(", ")}.`,
    };
  }
  return { valid: true, invalidVariables: [], error: null };
}

export function validateAndSanitizeNotificationSettings(raw: unknown): {
  ok: true;
  settings: OrderNotificationSettings;
} | {
  ok: false;
  error: string;
} {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Configurações de notificação inválidas." };
  }
  const merged = mergeNotificationSettings(raw);
  const templateKeys: OrderNotificationTemplateKey[] = [
    "order_received",
    "order_preparing",
    "order_dispatched",
    "order_ready_for_pickup",
    "order_completed_delivery",
    "order_completed_pickup",
  ];
  for (const key of templateKeys) {
    const check = validateNotificationTemplate(merged.templates[key]);
    if (!check.valid) {
      return { ok: false, error: `${key}: ${check.error}` };
    }
  }
  return { ok: true, settings: merged };
}

export function normalizeBrCustomerPhone(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim();
  if (!s || s.toLowerCase().includes("@g.us")) return null;
  const digits = s.split("@")[0].split(":")[0].replace(/\D/g, "");
  if (!digits) return null;

  let normalized = digits;
  let local = digits;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    local = digits.slice(2);
  } else if (digits.length === 10 || digits.length === 11) {
    normalized = `55${digits}`;
    local = digits;
  } else {
    return null;
  }
  if (/^(\d)\1+$/.test(local)) return null;
  const ddd = Number(local.slice(0, 2));
  if (!Number.isInteger(ddd) || ddd < 11 || ddd > 99) return null;
  return normalized;
}

export function extractFirstName(fullName: string | null | undefined): string {
  const cleaned = String(fullName ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[*_~`]/g, "")
    .trim();
  if (!cleaned) return "Cliente";
  return (cleaned.split(/\s+/)[0] || "Cliente").slice(0, 40);
}

export function formatStoreAddressLine(settings: {
  address?: string | null;
  city?: string | null;
  state?: string | null;
} | null): string {
  const addr = String(settings?.address ?? "").trim();
  if (!addr) return "";
  const city = String(settings?.city ?? "").trim();
  const state = String(settings?.state ?? "").trim();
  const cityState = city && state ? `${city}/${state}` : city || state;
  if (!cityState || addr.toLowerCase().includes(city.toLowerCase())) {
    return addr;
  }
  return `${addr} — ${cityState}`;
}

export function getStatusLabelPtBr(
  eventType: OrderNotificationEventType,
  deliveryType: "delivery" | "pickup"
): string {
  switch (eventType) {
    case "order_received":
      return "Pedido recebido";
    case "order_preparing":
      return "Em preparação";
    case "order_dispatched":
      return "Saiu para entrega";
    case "order_ready_for_pickup":
      return "Pronto para retirada";
    case "order_completed":
      return deliveryType === "pickup" ? "Pedido retirado" : "Pedido entregue";
  }
}

export function renderNotificationMessage(
  settings: OrderNotificationSettings,
  eventType: OrderNotificationEventType,
  params: {
    customerName: string;
    orderNumber: number;
    deliveryType: "delivery" | "pickup";
    storeName: string;
    storeAddress: string;
  }
): string {
  const templateKey: OrderNotificationTemplateKey =
    eventType === "order_completed"
      ? params.deliveryType === "pickup"
        ? "order_completed_pickup"
        : "order_completed_delivery"
      : eventType;

  const template = settings.templates[templateKey] || DEFAULT_ORDER_NOTIFICATION_TEMPLATES[templateKey];
  const cleanCustomer = String(params.customerName ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[*_~`]/g, "")
    .trim() || "Cliente";
  const cleanStoreName = String(params.storeName ?? "").trim() || "Lanchonete Martins";
  const cleanStoreAddress = String(params.storeAddress ?? "").trim();

  const vars: Record<string, string> = {
    primeiro_nome: extractFirstName(cleanCustomer),
    nome_cliente: cleanCustomer,
    numero_pedido: String(params.orderNumber),
    nome_estabelecimento: cleanStoreName,
    endereco_estabelecimento: cleanStoreAddress,
    modalidade: params.deliveryType === "pickup" ? "Retirada no balcão" : "Delivery",
    status_pedido: getStatusLabelPtBr(eventType, params.deliveryType),
  };

  const lines = template.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if (!cleanStoreAddress && line.includes("{endereco_estabelecimento}")) {
      continue;
    }
    out.push(
      line.replace(/\{([a-z_]+)\}/g, (full, key: string) =>
        Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : full
      )
    );
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface NotificationSendTransportResult {
  ok: boolean;
  providerMessageId: string | null;
  error: string | null;
  isAmbiguousTimeout?: boolean;
}

export type SendCustomerWhatsAppFn = (
  phone: string,
  text: string
) => Promise<NotificationSendTransportResult>;

async function ensureCustomerConversation(
  db: any,
  customerPhone: string,
  customerName: string | null
): Promise<string | null> {
  const { data: existing } = await db
    .from("whatsapp_conversations")
    .select("id")
    .eq("customer_phone", customerPhone)
    .maybeSingle();

  if (existing?.id) return existing.id;

  const nowIso = new Date().toISOString();
  const { data: created } = await db
    .from("whatsapp_conversations")
    .insert({
      customer_phone: customerPhone,
      customer_name: customerName || null,
      status: "bot_active",
      last_message_at: nowIso,
    })
    .select("id")
    .maybeSingle();

  if (created?.id) return created.id;

  const { data: retry } = await db
    .from("whatsapp_conversations")
    .select("id")
    .eq("customer_phone", customerPhone)
    .maybeSingle();
  return retry?.id ?? null;
}

async function tryReconcileAmbiguousSend(
  db: any,
  conversationId: string | null,
  expectedBody: string,
  sinceIso: string
): Promise<string | null> {
  if (!conversationId) return null;
  const { data: msgs } = await db
    .from("whatsapp_messages")
    .select("provider_message_id,body,delivery_status")
    .eq("conversation_id", conversationId)
    .eq("direction", "outbound")
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(10);

  const found = (msgs ?? []).find(
    (m: any) =>
      typeof m.body === "string" &&
      m.body.trim() === expectedBody.trim() &&
      m.provider_message_id &&
      m.delivery_status !== "failed"
  );
  return found?.provider_message_id ?? null;
}

export interface ProcessOutboxSummary {
  claimed: number;
  sent: number;
  skipped: number;
  retried: number;
  failed: number;
}

export async function processOrderCustomerNotifications(
  db: any,
  sendText: SendCustomerWhatsAppFn,
  options: {
    orderId?: string | null;
    limit?: number;
    workerId?: string;
  } = {}
): Promise<ProcessOutboxSummary> {
  const summary: ProcessOutboxSummary = {
    claimed: 0,
    sent: 0,
    skipped: 0,
    retried: 0,
    failed: 0,
  };

  try {
    const { data: claimedRows, error: claimErr } = await db.rpc(
      "claim_order_customer_notifications",
      {
        p_order_id: options.orderId ?? null,
        p_limit: options.limit ?? 10,
        p_worker_id: options.workerId ?? "martins-edge",
      }
    );

    if (claimErr) {
      console.error("claim_order_customer_notifications RPC failed:", claimErr.message ?? claimErr);
      return summary;
    }

    const rows = Array.isArray(claimedRows) ? claimedRows : [];
    summary.claimed = rows.length;
    if (rows.length === 0) return summary;

    const [{ data: pubSettings }, { data: privSettings }] = await Promise.all([
      db
        .from("restaurant_public_settings")
        .select("name,address,city,state")
        .eq("id", 1)
        .maybeSingle(),
      db
        .from("restaurant_private_settings")
        .select("assistant_config")
        .eq("id", 1)
        .maybeSingle(),
    ]);

    const assistantCfg = (privSettings?.assistant_config ?? {}) as Record<string, unknown>;
    const notifSettings = mergeNotificationSettings(assistantCfg.order_status_notifications);
    const storeName = String(pubSettings?.name ?? "Lanchonete Martins").trim() || "Lanchonete Martins";
    const storeAddress = formatStoreAddressLine(pubSettings);
    const kitchenPhone = normalizeBrCustomerPhone(
      typeof assistantCfg.kitchen_whatsapp_phone === "string"
        ? assistantCfg.kitchen_whatsapp_phone
        : null
    );

    for (const row of rows) {
      const eventType = row.event_type as OrderNotificationEventType;
      const deliveryType = (row.current_delivery_type === "pickup" ? "pickup" : "delivery") as
        | "delivery"
        | "pickup";
      const currentStatus = String(row.current_order_status ?? "");

      // 1. Validações de configuração, cancelamento, modalidade, ordenação e validade temporal
      let skipReason: string | null = null;
      if (!notifSettings.enabled || !notifSettings.events[eventType]) {
        skipReason = "disabled_by_settings";
      } else if (currentStatus === "cancelled") {
        skipReason = "order_cancelled";
      } else if (deliveryType === "delivery" && eventType === "order_ready_for_pickup") {
        skipReason = "modality_mismatch";
      } else if (deliveryType === "pickup" && eventType === "order_dispatched") {
        skipReason = "modality_mismatch";
      } else if (eventType === "order_completed" && currentStatus !== "delivered") {
        skipReason = "order_not_delivered";
      } else if ((STATUS_RANK[currentStatus] ?? 0) > (EVENT_RANK[eventType] ?? 0)) {
        skipReason = "superseded_by_newer_status";
      } else {
        const createdMs = Date.parse(String(row.created_at ?? ""));
        const maxAgeMs = eventType === "order_completed" ? 6 * 3600_000 : 2 * 3600_000;
        if (Number.isFinite(createdMs) && Date.now() - createdMs > maxAgeMs) {
          skipReason = "expired_stale_notification";
        }
      }

      const phone = normalizeBrCustomerPhone(row.recipient_phone);
      if (!skipReason && !phone) {
        skipReason = "invalid_phone";
      }
      if (!skipReason && kitchenPhone && phone === kitchenPhone) {
        skipReason = "kitchen_phone_blocked";
      }

      if (skipReason) {
        await db.rpc("complete_order_customer_notification", {
          p_notification_id: row.id,
          p_status: "skipped",
          p_skip_reason: skipReason,
        });
        summary.skipped += 1;
        continue;
      }

      // 2. Renderização determinística da mensagem (sem uso de LLM)
      const messageBody = renderNotificationMessage(notifSettings, eventType, {
        customerName: String(row.customer_name ?? "Cliente"),
        orderNumber: Number(row.order_number),
        deliveryType,
        storeName,
        storeAddress,
      });

      const conversationId = await ensureCustomerConversation(
        db,
        phone!,
        String(row.customer_name ?? "") || null
      );

      // 3. Reconciliação de timeout anterior: evita duplicidade se o provedor já entregou a mensagem
      if (
        Number(row.attempt_count ?? 1) > 1 &&
        typeof row.last_error === "string" &&
        row.last_error.includes("timeout")
      ) {
        const reconciledId = await tryReconcileAmbiguousSend(
          db,
          conversationId,
          messageBody,
          new Date(Date.now() - 10 * 60_000).toISOString()
        );
        if (reconciledId) {
          await db.rpc("complete_order_customer_notification", {
            p_notification_id: row.id,
            p_status: "sent",
            p_message_body: messageBody,
            p_provider_message_id: reconciledId,
          });
          summary.sent += 1;
          continue;
        }
      }

      // 4. Persiste message_body antes da chamada externa (previne race com echo SEND_MESSAGE no webhook)
      await db
        .from("order_customer_notifications")
        .update({ message_body: messageBody, updated_at: new Date().toISOString() })
        .eq("id", row.id);

      let queuedMsgId: string | null = null;
      if (conversationId) {
        const { data: qMsg } = await db
          .from("whatsapp_messages")
          .insert({
            conversation_id: conversationId,
            order_id: row.order_id,
            direction: "outbound",
            actor: "system",
            message_type: "order_status_notification",
            body: messageBody,
            delivery_status: "queued",
            metadata: {
              auto_order_notification: true,
              notification_id: row.id,
              event_type: eventType,
              order_number: Number(row.order_number),
              delivery_type: deliveryType,
            },
          })
          .select("id")
          .maybeSingle();
        queuedMsgId = qMsg?.id ?? null;
      }

      // 5. Envio real pela instância de ATENDIMENTO (nunca grupo da cozinha)
      const sendRes = await sendText(phone!, messageBody);

      if (sendRes.ok) {
        await db.rpc("complete_order_customer_notification", {
          p_notification_id: row.id,
          p_status: "sent",
          p_message_body: messageBody,
          p_provider_message_id: sendRes.providerMessageId,
        });

        if (queuedMsgId) {
          await db
            .from("whatsapp_messages")
            .update({
              delivery_status: "sent",
              provider_message_id: sendRes.providerMessageId,
            })
            .eq("id", queuedMsgId);
        }
        // Atualiza apenas last_message_at — NUNCA altera status bot_active / human_active!
        if (conversationId) {
          await db
            .from("whatsapp_conversations")
            .update({ last_message_at: new Date().toISOString() })
            .eq("id", conversationId);
        }
        summary.sent += 1;
      } else {
        if (queuedMsgId) {
          await db.from("whatsapp_messages").delete().eq("id", queuedMsgId);
        }

        const attempts = Number(row.attempt_count ?? 1);
        const maxAttempts = Number(row.max_attempts ?? 5);
        const errTag = sendRes.isAmbiguousTimeout
          ? `timeout_ambiguous: ${sendRes.error ?? "tempo limite"}`
          : sendRes.error ?? "Falha temporária no envio via WhatsApp.";

        if (attempts < maxAttempts) {
          const delaySec =
            RETRY_BACKOFF_SECONDS[Math.min(attempts - 1, RETRY_BACKOFF_SECONDS.length - 1)] ?? 300;
          const nextRetryIso = new Date(Date.now() + delaySec * 1000).toISOString();
          await db.rpc("complete_order_customer_notification", {
            p_notification_id: row.id,
            p_status: "pending",
            p_message_body: messageBody,
            p_error: errTag,
            p_next_retry_at: nextRetryIso,
          });
          summary.retried += 1;
        } else {
          await db.rpc("complete_order_customer_notification", {
            p_notification_id: row.id,
            p_status: "failed",
            p_message_body: messageBody,
            p_error: errTag,
          });
          summary.failed += 1;
        }
      }
    }
  } catch (err) {
    console.error(
      "processOrderCustomerNotifications unexpected error:",
      err instanceof Error ? err.message : String(err)
    );
  }

  return summary;
}
