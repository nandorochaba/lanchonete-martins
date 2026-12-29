import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

/**
 * ============================================================================
 * SUÍTE ISOLADA DE TESTES — NOTIFICAÇÕES AUTOMÁTICAS DE PEDIDOS VIA WHATSAPP
 * Cobre todos os 30 cenários obrigatórios (Seção 13) sem enviar nenhuma
 * mensagem real a clientes nem tocar no banco de produção.
 * ============================================================================
 */

const rootDir = process.cwd();
const tmpFront = path.join(rootDir, 'scripts', '_notif_front_bundle.mjs');
const tmpBack = path.join(rootDir, 'scripts', '_notif_back_bundle.mjs');

await Promise.all([
  build({
    entryPoints: [path.join(rootDir, 'src/admin/utils/orderNotifications.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: tmpFront,
  }),
  build({
    entryPoints: [path.join(rootDir, 'supabase/functions/_shared/orderNotifications.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: tmpBack,
  }),
]);

const frontMod = await import('file://' + tmpFront.replace(/\\/g, '/'));
const backMod = await import('file://' + tmpBack.replace(/\\/g, '/'));
fs.rmSync(tmpFront, { force: true });
fs.rmSync(tmpBack, { force: true });

const EVENT_RANK = backMod.EVENT_RANK;
const STATUS_RANK = backMod.STATUS_RANK;

/**
 * Harness em memória fiel às tabelas, triggers e RPCs da migration SQL
 * (`order_whatsapp_notifications_migration.sql`) + transporte Evolution Go simulado.
 */
class IsolatedNotificationHarness {
  constructor() {
    this.nowMs = Date.UTC(2026, 11, 29, 22, 30, 0);
    this.rolloutAtMs = this.nowMs - 10 * 60_000;
    this.seq = 1;
    this.storeSettings = {
      name: 'Lanchonete Martins',
      address: 'Rua Eliaquim Tero, N 300',
      city: 'Lagoa Formosa',
      state: 'MG',
    };
    this.assistantConfig = {
      order_status_notifications_rollout_at: new Date(this.rolloutAtMs).toISOString(),
      order_status_notifications: backMod.getDefaultNotificationSettings(),
      kitchen_whatsapp_phone: '5534999314532',
      kitchen_group_jid: '120363999999999999@g.us',
    };
    this.orders = new Map();
    this.history = [];
    this.notifications = [];
    this.conversations = [];
    this.messages = [];
    this.sentTransportLog = [];
    this.transportMode = 'online'; // 'online' | 'offline' | 'timeout_delivered' | 'timeout_lost'
    this.dbFailNextTransition = false;
  }

  nowIso() {
    return new Date(this.nowMs).toISOString();
  }

  advanceTimeMs(ms) {
    this.nowMs += ms;
  }

  nextId(prefix) {
    return `${prefix}-${this.seq++}`;
  }

  createOrder({
    orderNumber = 2000 + this.seq,
    customerName = 'Mariana Oliveira',
    customerPhone = '5534991112233',
    deliveryType = 'delivery',
    status = 'pending_confirmation',
    channel = 'catalog',
    createdAtMs = this.nowMs,
  } = {}) {
    const id = this.nextId('ord');
    const order = {
      id,
      order_number: orderNumber,
      customer_name: customerName,
      customer_phone: customerPhone,
      delivery_type: deliveryType,
      status,
      channel,
      created_at: new Date(createdAtMs).toISOString(),
      updated_at: new Date(createdAtMs).toISOString(),
    };
    this.orders.set(id, order);
    this._runOrderTrigger('INSERT', null, order);
    return order;
  }

  _runOrderTrigger(op, oldStatus, order) {
    if (op === 'UPDATE' && oldStatus === order.status) return;
    const createdMs = Date.parse(order.created_at);
    if (createdMs < this.nowMs - 24 * 3600_000) return;
    if (createdMs < this.rolloutAtMs) return;

    if (order.status === 'cancelled') {
      for (const n of this.notifications) {
        if (n.order_id === order.id && (n.status === 'pending' || n.status === 'failed')) {
          n.status = 'skipped';
          n.skip_reason = 'order_cancelled';
          n.updated_at = this.nowIso();
        }
      }
      return;
    }

    let eventType = null;
    if (order.status === 'confirmed') eventType = 'order_received';
    else if (order.status === 'preparing') eventType = 'order_preparing';
    else if ((order.status === 'ready' || order.status === 'out_for_delivery') && order.delivery_type === 'delivery') {
      eventType = 'order_dispatched';
    } else if (order.status === 'ready' && order.delivery_type === 'pickup') {
      eventType = 'order_ready_for_pickup';
    } else if (order.status === 'delivered') {
      eventType = 'order_completed';
    }
    if (!eventType) return;

    const rank = EVENT_RANK[eventType];
    for (const n of this.notifications) {
      if (
        n.order_id === order.id &&
        (n.status === 'pending' || n.status === 'failed') &&
        EVENT_RANK[n.event_type] < rank
      ) {
        n.status = 'skipped';
        n.skip_reason = 'superseded_by_newer_status';
        n.updated_at = this.nowIso();
      }
    }

    // UNIQUE(order_id, event_type)
    if (this.notifications.some((n) => n.order_id === order.id && n.event_type === eventType)) {
      return;
    }

    const cfg = backMod.mergeNotificationSettings(this.assistantConfig.order_status_notifications);
    const phone = backMod.normalizeBrCustomerPhone(order.customer_phone);
    let skipReason = null;
    if (!cfg.enabled || !cfg.events[eventType]) {
      skipReason = 'disabled_by_settings';
    } else if (!String(order.customer_phone ?? '').trim()) {
      skipReason = 'missing_phone';
    } else if (!phone) {
      skipReason = 'invalid_phone';
    } else if (phone === this.assistantConfig.kitchen_whatsapp_phone) {
      skipReason = 'kitchen_phone_blocked';
    }

    this.notifications.push({
      id: this.nextId('notif'),
      order_id: order.id,
      order_number: order.order_number,
      event_type: eventType,
      delivery_type: order.delivery_type,
      target_status: order.status,
      recipient_phone: phone,
      message_body: null,
      status: skipReason ? 'skipped' : 'pending',
      skip_reason: skipReason,
      attempt_count: 0,
      max_attempts: 5,
      next_retry_at: this.nowIso(),
      locked_at: null,
      locked_by: null,
      provider_message_id: null,
      provider_delivery_status: null,
      last_error: null,
      triggered_by: op === 'INSERT' ? 'order_insert' : 'status_update',
      resend_count: 0,
      last_resent_at: null,
      last_resent_by: null,
      sent_at: null,
      created_at: this.nowIso(),
      updated_at: this.nowIso(),
    });
  }

  transitionOrder(orderId, targetStatus, {
    note = null,
    actorName = 'Operador',
    actorRole = 'owner',
    autoConfirm = false,
    autoDispatchDelivery = false,
  } = {}) {
    if (this.dbFailNextTransition) {
      this.dbFailNextTransition = false;
      throw new Error('Falha simulada na escrita do banco de dados.');
    }
    const order = this.orders.get(orderId);
    if (!order) throw new Error('Pedido não encontrado.');
    const current = order.status;
    if (current === targetStatus) {
      return { ok: true, idempotent: true, previous_status: current, final_status: current, steps: [] };
    }
    if (targetStatus === 'out_for_delivery' && order.delivery_type === 'pickup') {
      throw new Error('Pedido de retirada no balcão não pode ir para entrega.');
    }

    let steps = [];
    if (current === 'pending_confirmation' && targetStatus === 'preparing' && autoConfirm) {
      if (!['owner', 'manager', 'attendant'].includes(actorRole)) {
        throw new Error('Permissão negada.');
      }
      steps = ['confirmed', 'preparing'];
    } else if (
      current === 'preparing' &&
      order.delivery_type === 'delivery' &&
      autoDispatchDelivery &&
      (targetStatus === 'ready' || targetStatus === 'out_for_delivery')
    ) {
      steps = ['ready', 'out_for_delivery'];
    } else {
      const allowed = {
        pending_confirmation: ['confirmed', 'cancelled'],
        confirmed: ['preparing', 'cancelled'],
        preparing: ['ready', 'cancelled'],
        ready: ['out_for_delivery', 'delivered', 'cancelled'],
        out_for_delivery: ['delivered', 'cancelled'],
        delivered: [],
        cancelled: [],
      };
      if (!(allowed[current] ?? []).includes(targetStatus)) {
        throw new Error(`Transição inválida: ${current} -> ${targetStatus}`);
      }
      steps = [targetStatus];
    }

    let prev = current;
    for (const st of steps) {
      order.status = st;
      order.updated_at = this.nowIso();
      this.history.push({
        id: this.nextId('hist'),
        order_id: order.id,
        old_status: prev,
        new_status: st,
        note: note || `Alterado por ${actorName}`,
        changed_by: actorName,
        created_at: this.nowIso(),
      });
      this._runOrderTrigger('UPDATE', prev, order);
      prev = st;
    }

    return { ok: true, idempotent: false, previous_status: current, final_status: prev, steps };
  }

  reserveForAssistant(orderId) {
    const order = this.orders.get(orderId);
    const exists = this.notifications.find(
      (n) => n.order_id === orderId && n.event_type === 'order_received'
    );
    if (exists) return { ok: true, reserved: false, notification_id: exists.id };
    const row = {
      id: this.nextId('notif'),
      order_id: order.id,
      order_number: order.order_number,
      event_type: 'order_received',
      delivery_type: order.delivery_type,
      target_status: 'confirmed',
      recipient_phone: backMod.normalizeBrCustomerPhone(order.customer_phone),
      message_body: null,
      status: 'processing',
      skip_reason: null,
      attempt_count: 1,
      max_attempts: 5,
      next_retry_at: this.nowIso(),
      locked_at: this.nowIso(),
      locked_by: 'martins-assistant',
      provider_message_id: null,
      provider_delivery_status: null,
      last_error: null,
      triggered_by: 'assistant_confirmation',
      resend_count: 0,
      last_resent_at: null,
      last_resent_by: null,
      sent_at: null,
      created_at: this.nowIso(),
      updated_at: this.nowIso(),
    };
    this.notifications.push(row);
    return { ok: true, reserved: true, notification_id: row.id };
  }

  requeueNotification(orderId, notifId, actorName) {
    const n = this.notifications.find((x) => x.id === notifId && x.order_id === orderId);
    const order = this.orders.get(orderId);
    if (!n || !order) throw new Error('Notificação não encontrada.');
    if (order.status === 'cancelled') throw new Error('Pedido cancelado.');
    if (STATUS_RANK[order.status] > EVENT_RANK[n.event_type]) {
      throw new Error('Notificação superada por etapa mais avançada.');
    }
    if (n.status === 'sent' && n.sent_at && this.nowMs - Date.parse(n.sent_at) < 60_000) {
      throw new Error('Cooldown de 60s ativo para evitar reenvio duplicado.');
    }
    n.status = 'pending';
    n.skip_reason = null;
    n.last_error = null;
    n.attempt_count = 0;
    n.next_retry_at = this.nowIso();
    n.resend_count += 1;
    n.last_resent_at = this.nowIso();
    n.last_resent_by = actorName;
    n.updated_at = this.nowIso();
    return { ok: true, notification_id: n.id, resend_count: n.resend_count };
  }

  createMockDb() {
    const harness = this;

    function makeQuery(table) {
      const filters = [];
      let orderField = null;
      let orderAsc = true;
      let limitCount = null;
      let pendingInsert = null;
      let pendingUpdate = null;
      let pendingDelete = false;

      const getRows = () => {
        if (table === 'restaurant_public_settings') return [{ id: 1, ...harness.storeSettings }];
        if (table === 'restaurant_private_settings') return [{ id: 1, assistant_config: harness.assistantConfig }];
        if (table === 'whatsapp_conversations') return harness.conversations;
        if (table === 'whatsapp_messages') return harness.messages;
        if (table === 'order_customer_notifications') return harness.notifications;
        return [];
      };

      const applyFilters = (rows) =>
        rows.filter((r) =>
          filters.every((f) => {
            if (f.op === 'eq') return r[f.col] === f.val;
            if (f.op === 'gte') return String(r[f.col] ?? '') >= String(f.val ?? '');
            return true;
          })
        );

      const exec = async (singleMode = null) => {
        const list = getRows();
        if (pendingInsert) {
          const rec = {
            id: harness.nextId(table.slice(0, 4)),
            created_at: harness.nowIso(),
            ...pendingInsert,
          };
          list.push(rec);
          return { data: singleMode ? rec : [rec], error: null };
        }
        if (pendingUpdate) {
          const matched = applyFilters(list);
          for (const item of matched) Object.assign(item, pendingUpdate);
          return { data: singleMode ? matched[0] ?? null : matched, error: null };
        }
        if (pendingDelete) {
          const matched = new Set(applyFilters(list));
          for (let i = list.length - 1; i >= 0; i--) {
            if (matched.has(list[i])) list.splice(i, 1);
          }
          return { data: null, error: null };
        }

        let out = applyFilters(list);
        if (orderField) {
          out = [...out].sort((a, b) => {
            const cmp = String(a[orderField] ?? '').localeCompare(String(b[orderField] ?? ''));
            return orderAsc ? cmp : -cmp;
          });
        }
        if (limitCount !== null) out = out.slice(0, limitCount);
        if (singleMode === 'maybeSingle') return { data: out[0] ?? null, error: null };
        return { data: out, error: null };
      };

      const builder = {
        select() { return builder; },
        eq(col, val) { filters.push({ op: 'eq', col, val }); return builder; },
        gte(col, val) { filters.push({ op: 'gte', col, val }); return builder; },
        order(col, opts = {}) { orderField = col; orderAsc = opts.ascending !== false; return builder; },
        limit(n) { limitCount = n; return builder; },
        insert(obj) { pendingInsert = obj; return builder; },
        update(obj) { pendingUpdate = obj; return builder; },
        delete() { pendingDelete = true; return builder; },
        maybeSingle() { return exec('maybeSingle'); },
        then(resolve, reject) { return exec(null).then(resolve, reject); },
      };
      return builder;
    }

    return {
      from: (table) => makeQuery(table),
      rpc: async (name, args = {}) => {
        if (name === 'claim_order_customer_notifications') {
          // Recupera locks expirados (> 2 min)
          for (const n of harness.notifications) {
            if (n.status === 'processing' && n.locked_at && harness.nowMs - Date.parse(n.locked_at) > 120_000) {
              n.status = 'pending';
              n.locked_at = null;
              n.locked_by = null;
              n.last_error = n.last_error || 'timeout_ambiguous_lock_recovered';
            }
          }
          const due = harness.notifications
            .filter(
              (n) =>
                n.status === 'pending' &&
                Date.parse(n.next_retry_at) <= harness.nowMs &&
                (!args.p_order_id || n.order_id === args.p_order_id)
            )
            .slice(0, args.p_limit ?? 10);

          const claimed = [];
          for (const n of due) {
            n.status = 'processing';
            n.locked_at = harness.nowIso();
            n.locked_by = args.p_worker_id ?? 'worker';
            n.attempt_count += 1;
            n.updated_at = harness.nowIso();
            const order = harness.orders.get(n.order_id);
            claimed.push({
              ...n,
              customer_name: order.customer_name,
              current_order_status: order.status,
              current_delivery_type: order.delivery_type,
              order_created_at: order.created_at,
            });
          }
          return { data: claimed, error: null };
        }

        if (name === 'complete_order_customer_notification') {
          const n = harness.notifications.find((x) => x.id === args.p_notification_id);
          if (!n) return { data: false, error: null };
          n.status = args.p_status;
          if (args.p_message_body) n.message_body = args.p_message_body;
          if (args.p_provider_message_id) n.provider_message_id = args.p_provider_message_id;
          if (args.p_status === 'sent') {
            n.provider_delivery_status = n.provider_delivery_status || 'sent';
            n.last_error = null;
            n.sent_at = n.sent_at || harness.nowIso();
          } else {
            if (args.p_error) n.last_error = args.p_error;
          }
          if (args.p_status === 'skipped') n.skip_reason = args.p_skip_reason || 'skipped';
          if (args.p_status === 'pending' && args.p_next_retry_at) {
            n.next_retry_at = args.p_next_retry_at;
          }
          n.locked_at = null;
          n.locked_by = null;
          n.updated_at = harness.nowIso();
          return { data: true, error: null };
        }

        return { data: null, error: new Error(`Unknown RPC ${name}`) };
      },
    };
  }

  async processOutbox(orderId = null, workerId = 'worker-1') {
    const db = this.createMockDb();
    const sendFn = async (phone, text) => {
      if (this.transportMode === 'offline') {
        return {
          ok: false,
          providerMessageId: null,
          error: 'Instância WhatsApp desconectada.',
          isAmbiguousTimeout: false,
        };
      }
      if (this.transportMode === 'timeout_delivered') {
        // Simula caso real: Evolution enviou ao WhatsApp, echo gravou msg com provider_message_id, mas resposta HTTP deu timeout!
        const deliveredId = `3EB0RECON${this.seq++}`;
        const conv = this.conversations.find((c) => c.customer_phone === phone);
        if (conv) {
          this.messages.push({
            id: this.nextId('echo'),
            conversation_id: conv.id,
            direction: 'outbound',
            actor: 'system',
            message_type: 'order_status_notification',
            body: text,
            provider_message_id: deliveredId,
            delivery_status: 'sent',
            created_at: this.nowIso(),
          });
        }
        this.sentTransportLog.push({ phone, text, providerMessageId: deliveredId });
        return {
          ok: false,
          providerMessageId: null,
          error: 'Tempo limite excedido (timeout)',
          isAmbiguousTimeout: true,
        };
      }
      if (this.transportMode === 'timeout_lost') {
        return {
          ok: false,
          providerMessageId: null,
          error: 'Falha HTTP 503 Evolution Go',
          isAmbiguousTimeout: false,
        };
      }
      const msgId = `3EB0MOCK${this.seq++}`;
      this.sentTransportLog.push({ phone, text, providerMessageId: msgId });
      return { ok: true, providerMessageId: msgId, error: null, isAmbiguousTimeout: false };
    };

    const origNow = Date.now;
    Date.now = () => this.nowMs;
    try {
      return await backMod.processOrderCustomerNotifications(db, sendFn, {
        orderId,
        limit: 20,
        workerId,
      });
    } finally {
      Date.now = origNow;
    }
  }
}

const passed = [];
function pass(id, label) {
  passed.push(`${String(id).padStart(2, '0')}. ${label}`);
}

// ============================================================================
// CENÁRIO 01 — Novo pedido delivery
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1001, customerName: 'Mariana Oliveira', deliveryType: 'delivery', status: 'confirmed' });
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.sentTransportLog.length, 1);
  assert.equal(h.sentTransportLog[0].phone, '5534991112233');
  assert.notEqual(h.sentTransportLog[0].phone, h.assistantConfig.kitchen_group_jid);
  assert.ok(h.sentTransportLog[0].text.includes('Olá, Mariana!'));
  assert.ok(h.sentTransportLog[0].text.includes('*#1001*'));
  assert.ok(h.sentTransportLog[0].text.includes('*Lanchonete Martins*'));
  pass(1, 'Novo pedido delivery');
}

// ============================================================================
// CENÁRIO 02 — Novo pedido para retirada
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1002, customerName: 'Carlos Silva', deliveryType: 'pickup', status: 'confirmed' });
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.notifications[0].event_type, 'order_received');
  assert.equal(h.notifications[0].delivery_type, 'pickup');
  assert.ok(h.sentTransportLog[0].text.includes('Olá, Carlos!'));
  pass(2, 'Novo pedido para retirada');
}

// ============================================================================
// CENÁRIO 03 — Pedido entrando em preparação
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1003, customerName: 'Lucas Ferreira', deliveryType: 'delivery', status: 'confirmed' });
  await h.processOutbox(o.id);
  h.transitionOrder(o.id, 'preparing', { actorName: 'Cozinha', actorRole: 'kitchen' });
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.sentTransportLog.length, 2);
  assert.ok(h.sentTransportLog[1].text.includes('Seu pedido já está sendo preparado!'));
  assert.ok(h.sentTransportLog[1].text.includes('Lucas, nossa equipe'));
  assert.ok(h.sentTransportLog[1].text.includes('*#1003*'));
  pass(3, 'Pedido entrando em preparação');
}

// ============================================================================
// CENÁRIO 04 — Delivery marcado como pronto (Cenário A)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1004, customerName: 'Juliana Rocha', deliveryType: 'delivery', status: 'preparing' });
  await h.processOutbox(o.id);
  const tx = h.transitionOrder(o.id, 'out_for_delivery', {
    actorName: 'Cozinha',
    actorRole: 'kitchen',
    autoDispatchDelivery: true,
  });
  assert.deepEqual(tx.steps, ['ready', 'out_for_delivery']);
  assert.equal(h.orders.get(o.id).status, 'out_for_delivery');
  assert.equal(h.history.filter((x) => x.order_id === o.id).length, 2);
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  const dispatchMsg = h.sentTransportLog[h.sentTransportLog.length - 1].text;
  assert.ok(dispatchMsg.includes('Seu pedido saiu para entrega!'));
  assert.ok(!dispatchMsg.includes('retirar no nosso balcão'));
  assert.equal(h.notifications.filter((n) => n.event_type === 'order_completed').length, 0);
  pass(4, 'Delivery marcado como pronto');
}

// ============================================================================
// CENÁRIO 05 — Retirada marcada como pronta (Cenário B + endereço opcional)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1005, customerName: 'Ana Paula', deliveryType: 'pickup', status: 'preparing' });
  await h.processOutbox(o.id);
  h.transitionOrder(o.id, 'ready', { actorName: 'Cozinha', actorRole: 'kitchen' });
  assert.equal(h.orders.get(o.id).status, 'ready');
  // Retirada NUNCA pode ir para out_for_delivery
  assert.throws(() => h.transitionOrder(o.id, 'out_for_delivery'), /retirada/i);
  await h.processOutbox(o.id);
  const msgWithAddr = h.sentTransportLog[h.sentTransportLog.length - 1].text;
  assert.ok(msgWithAddr.includes('Seu pedido está pronto para retirada!'));
  assert.ok(msgWithAddr.includes('📍 Rua Eliaquim Tero, N 300 — Lagoa Formosa/MG'));
  assert.ok(!msgWithAddr.includes('entregador'));

  // Sem endereço cadastrado: linha 📍 deve ser ocultada automaticamente
  h.storeSettings.address = '';
  const o2 = h.createOrder({ orderNumber: 1006, customerName: 'Bruno', deliveryType: 'pickup', status: 'preparing' });
  await h.processOutbox(o2.id);
  h.transitionOrder(o2.id, 'ready');
  await h.processOutbox(o2.id);
  const msgNoAddr = h.sentTransportLog[h.sentTransportLog.length - 1].text;
  assert.ok(msgNoAddr.includes('pronto para retirada'));
  assert.equal(msgNoAddr.includes('📍'), false);
  pass(5, 'Retirada marcada como pronta');
}

// ============================================================================
// CENÁRIO 06 — Confirmação de entrega (Delivery -> delivered)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1007, customerName: 'Rafael Mendes', deliveryType: 'delivery', status: 'out_for_delivery' });
  await h.processOutbox(o.id);
  // Enquanto em out_for_delivery NÃO envia agradecimento
  assert.equal(h.sentTransportLog.some((m) => m.text.includes('Pedido entregue!')), false);
  h.transitionOrder(o.id, 'delivered');
  await h.processOutbox(o.id);
  const lastMsg = h.sentTransportLog[h.sentTransportLog.length - 1].text;
  assert.ok(lastMsg.includes('Pedido entregue!'));
  assert.ok(lastMsg.includes('Rafael, esperamos que você aproveite'));
  pass(6, 'Confirmação de entrega');
}

// ============================================================================
// CENÁRIO 07 — Confirmação de retirada (Pickup -> delivered)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1008, customerName: 'Fernanda Alves', deliveryType: 'pickup', status: 'ready' });
  await h.processOutbox(o.id);
  h.transitionOrder(o.id, 'delivered');
  await h.processOutbox(o.id);
  const lastMsg = h.sentTransportLog[h.sentTransportLog.length - 1].text;
  assert.ok(lastMsg.includes('Pedido retirado com sucesso!'));
  assert.ok(lastMsg.includes('Volte sempre!'));
  pass(7, 'Confirmação de retirada');
}

// ============================================================================
// CENÁRIO 08 — Pedido cancelado
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1009, deliveryType: 'delivery', status: 'confirmed' });
  // Cancela antes mesmo do envio pendente sair
  h.transitionOrder(o.id, 'cancelled');
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 0);
  assert.equal(h.sentTransportLog.length, 0);
  assert.equal(h.notifications[0].status, 'skipped');
  assert.equal(h.notifications[0].skip_reason, 'order_cancelled');
  assert.throws(() => h.transitionOrder(o.id, 'preparing'));
  assert.throws(() => h.requeueNotification(o.id, h.notifications[0].id, 'Owner'));
  pass(8, 'Pedido cancelado');
}

// ============================================================================
// CENÁRIO 09 — Alteração repetida do mesmo status
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1010, deliveryType: 'delivery', status: 'confirmed' });
  await h.processOutbox(o.id);
  const r1 = h.transitionOrder(o.id, 'preparing');
  const r2 = h.transitionOrder(o.id, 'preparing');
  assert.equal(r1.idempotent, false);
  assert.equal(r2.idempotent, true);
  await h.processOutbox(o.id);
  assert.equal(h.sentTransportLog.filter((m) => m.text.includes('preparado')).length, 1);
  pass(9, 'Alteração repetida do mesmo status');
}

// ============================================================================
// CENÁRIO 10 — Dois operadores alterando o mesmo pedido simultaneamente
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1011, deliveryType: 'delivery', status: 'confirmed' });
  await h.processOutbox(o.id);
  const opA = h.transitionOrder(o.id, 'preparing', { actorName: 'Operador A' });
  const opB = h.transitionOrder(o.id, 'preparing', { actorName: 'Operador B' });
  assert.equal(opA.idempotent, false);
  assert.equal(opB.idempotent, true);
  await h.processOutbox(o.id);
  assert.equal(h.notifications.filter((n) => n.event_type === 'order_preparing').length, 1);
  assert.equal(h.sentTransportLog.filter((m) => m.text.includes('preparado')).length, 1);
  pass(10, 'Dois operadores alterando o mesmo pedido');
}

// ============================================================================
// CENÁRIO 11 — Dois painéis da cozinha abertos simultaneamente (concorrência)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1012, deliveryType: 'delivery', status: 'preparing' });
  // Dois workers paralelos disputam a mesma fila (FOR UPDATE SKIP LOCKED)
  const [w1, w2] = await Promise.all([
    h.processOutbox(o.id, 'kds-tablet-1'),
    h.processOutbox(o.id, 'kds-tablet-2'),
  ]);
  assert.equal(w1.sent + w2.sent, 1);
  assert.equal(h.sentTransportLog.length, 1);
  pass(11, 'Dois painéis da cozinha abertos simultaneamente');
}

// ============================================================================
// CENÁRIO 12 — WhatsApp desconectado
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  h.transportMode = 'offline';
  const o = h.createOrder({ orderNumber: 1013, deliveryType: 'delivery', status: 'confirmed' });
  const tx = h.transitionOrder(o.id, 'preparing');
  assert.equal(tx.ok, true);
  assert.equal(h.orders.get(o.id).status, 'preparing');
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 0);
  assert.equal(sum.retried, 1);
  const prepNotif = h.notifications.find((n) => n.event_type === 'order_preparing');
  assert.equal(prepNotif.status, 'pending');
  assert.equal(prepNotif.attempt_count, 1);
  assert.ok(prepNotif.last_error.includes('desconectada'));
  pass(12, 'WhatsApp desconectado');
}

// ============================================================================
// CENÁRIO 13 — Reconexão automática do WhatsApp (recuperação + descarte obsoleto)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  h.transportMode = 'offline';
  const o = h.createOrder({ orderNumber: 1014, deliveryType: 'delivery', status: 'preparing' });
  await h.processOutbox(o.id); // falha tentativa 1 -> backoff 30s
  assert.equal(h.sentTransportLog.length, 0);
  // Reconecta após 35s
  h.advanceTimeMs(35_000);
  h.transportMode = 'online';
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.sentTransportLog.length, 1);

  // Caso obsoleto: pedido ficou 3 horas sem conexão -> reconexão NÃO envia aviso vencido
  h.transportMode = 'offline';
  const oStale = h.createOrder({ orderNumber: 1015, deliveryType: 'delivery', status: 'preparing' });
  await h.processOutbox(oStale.id);
  h.advanceTimeMs(3 * 3600_000);
  h.transportMode = 'online';
  const sumStale = await h.processOutbox(oStale.id);
  assert.equal(sumStale.sent, 0);
  assert.equal(sumStale.skipped, 1);
  const staleNotif = h.notifications.find((n) => n.order_id === oStale.id);
  assert.equal(staleNotif.skip_reason, 'expired_stale_notification');
  pass(13, 'Reconexão automática do WhatsApp');
}

// ============================================================================
// CENÁRIO 14 — Falha temporária do Evolution Go (backoff + limite + reconciliação timeout)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  h.transportMode = 'timeout_lost';
  const o = h.createOrder({ orderNumber: 1016, deliveryType: 'delivery', status: 'preparing' });
  for (let i = 1; i <= 5; i++) {
    await h.processOutbox(o.id);
    if (i < 5) h.advanceTimeMs(16 * 60_000);
  }
  const failedNotif = h.notifications.find((n) => n.order_id === o.id);
  assert.equal(failedNotif.status, 'failed');
  assert.equal(failedNotif.attempt_count, 5);

  // Teste de reconciliação em timeout ambíguo (enviou mas HTTP deu timeout -> 2ª tentativa reconcilia sem duplicar!)
  const h2 = new IsolatedNotificationHarness();
  h2.transportMode = 'timeout_delivered';
  const o2 = h2.createOrder({ orderNumber: 1017, deliveryType: 'delivery', status: 'preparing' });
  await h2.processOutbox(o2.id); // tentativa 1: enviou no transport, mas retornou timeout ambíguo
  assert.equal(h2.sentTransportLog.length, 1);
  h2.advanceTimeMs(35_000);
  h2.transportMode = 'online';
  const recSum = await h2.processOutbox(o2.id);
  assert.equal(recSum.sent, 1);
  assert.equal(h2.sentTransportLog.length, 1, 'Reconciliação deve evitar 2º envio após timeout ambíguo');
  pass(14, 'Falha temporária do Evolution Go e reconciliação de timeout');
}

// ============================================================================
// CENÁRIO 15 — Telefone inválido
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  for (const badPhone of ['123', '00000000000', '99999999999', '12036300012345@g.us', 'abc']) {
    h.createOrder({ customerPhone: badPhone, status: 'confirmed' });
  }
  const sum = await h.processOutbox();
  assert.equal(sum.sent, 0);
  assert.equal(h.sentTransportLog.length, 0);
  assert.ok(h.notifications.every((n) => n.status === 'skipped' && n.skip_reason === 'invalid_phone'));
  pass(15, 'Telefone inválido');
}

// ============================================================================
// CENÁRIO 16 — Pedido sem telefone
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  h.createOrder({ customerPhone: '', status: 'confirmed' });
  h.createOrder({ customerPhone: null, status: 'confirmed' });
  const sum = await h.processOutbox();
  assert.equal(sum.sent, 0);
  assert.equal(h.sentTransportLog.length, 0);
  assert.ok(h.notifications.every((n) => n.status === 'skipped' && n.skip_reason === 'missing_phone'));
  pass(16, 'Pedido sem telefone');
}

// ============================================================================
// CENÁRIO 17 — Pedido criado pelo catálogo
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1018, channel: 'catalog', status: 'pending_confirmation' });
  // Ainda em pending_confirmation -> não envia nada
  assert.equal(h.notifications.length, 0);
  // Ao confirmar pelo fluxo do catálogo (direct_group)
  h.transitionOrder(o.id, 'confirmed', { actorName: 'Cardápio Online' });
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.sentTransportLog[0].phone, '5534991112233');
  pass(17, 'Pedido criado pelo catálogo');
}

// ============================================================================
// CENÁRIO 18 — Pedido criado/confirmado pelo assistente IA (zero duplicidade Etapa 1)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1019, channel: 'catalog', status: 'pending_confirmation' });
  // Assistente reserva order_received ANTES da confirmação no banco
  const reserved = h.reserveForAssistant(o.id);
  assert.equal(reserved.reserved, true);
  h.transitionOrder(o.id, 'confirmed', { actorName: 'Assistente Automático' });
  // Finaliza reserva com o ID da mensagem já enviada pelo assistente
  const db = h.createMockDb();
  await db.rpc('complete_order_customer_notification', {
    p_notification_id: reserved.notification_id,
    p_status: 'sent',
    p_message_body: '✅ *Pedido #1019 confirmado e enviado para a cozinha!*',
    p_provider_message_id: '3EB0ASSIST1019',
  });
  // Outbox worker não deve disparar segunda mensagem de order_received
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 0);
  assert.equal(h.sentTransportLog.length, 0);
  assert.equal(h.notifications.filter((n) => n.order_id === o.id).length, 1);
  pass(18, 'Pedido criado pelo assistente IA (sem duplicar confirmação)');
}

// ============================================================================
// CENÁRIO 19 — Pedido criado manualmente pelo painel
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1020, channel: 'manual', status: 'confirmed', customerPhone: '(34) 99888-7766' });
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.sentTransportLog[0].phone, '5534998887766');
  pass(19, 'Pedido criado manualmente');
}

// ============================================================================
// CENÁRIO 20 — Conversa em atendimento humano (human_active preservado)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  h.conversations.push({
    id: 'conv-human-1',
    customer_phone: '5534991112233',
    customer_name: 'Mariana Oliveira',
    status: 'human_active',
    human_taken_by: 'Nando',
    last_message_at: h.nowIso(),
  });
  const o = h.createOrder({ orderNumber: 1021, customerPhone: '5534991112233', status: 'preparing' });
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.conversations[0].status, 'human_active', 'Não deve alterar status human_active');
  const logged = h.messages.find((m) => m.order_id === o.id);
  assert.equal(logged.actor, 'system');
  assert.equal(logged.message_type, 'order_status_notification');
  assert.equal(logged.metadata.auto_order_notification, true);
  pass(20, 'Conversa em atendimento humano');
}

// ============================================================================
// CENÁRIO 21 — Conversa em atendimento automático (bot_active preservado, sem loop)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  h.conversations.push({
    id: 'conv-bot-1',
    customer_phone: '5534991112233',
    customer_name: 'Mariana Oliveira',
    status: 'bot_active',
    last_message_at: h.nowIso(),
  });
  const o = h.createOrder({ orderNumber: 1022, customerPhone: '5534991112233', status: 'preparing' });
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.conversations[0].status, 'bot_active', 'Não deve pausar bot_active');
  const assistantSrc = fs.readFileSync(
    path.join(rootDir, 'supabase/functions/martins-assistant/index.ts'),
    'utf8'
  );
  assert.ok(assistantSrc.includes('order_customer_notifications'), 'Webhook deve ignorar echo de notificações automáticas');
  assert.ok(assistantSrc.includes('isOrderStatusInquiry'), 'Assistente deve consultar status real do pedido');
  pass(21, 'Conversa em atendimento automático');
}

// ============================================================================
// CENÁRIO 22 — Notificações desativadas nas configurações
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  h.assistantConfig.order_status_notifications.enabled = false;
  const o = h.createOrder({ orderNumber: 1023, status: 'confirmed' });
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 0);
  assert.equal(h.notifications[0].status, 'skipped');
  assert.equal(h.notifications[0].skip_reason, 'disabled_by_settings');

  // Toggle individual desligado (order_preparing = false, demais = true)
  h.assistantConfig.order_status_notifications.enabled = true;
  h.assistantConfig.order_status_notifications.events.order_preparing = false;
  h.transitionOrder(o.id, 'preparing');
  await h.processOutbox(o.id);
  const prepRow = h.notifications.find((n) => n.event_type === 'order_preparing');
  assert.equal(prepRow.status, 'skipped');
  assert.equal(prepRow.skip_reason, 'disabled_by_settings');
  pass(22, 'Notificações desativadas nas configurações');
}

// ============================================================================
// CENÁRIO 23 — Mensagens personalizadas pelo proprietário + validação variáveis
// ============================================================================
{
  const badCheck = frontMod.validateNotificationTemplate('Olá {primeiro_nome}, senha: {db_password}');
  assert.equal(badCheck.valid, false);
  assert.deepEqual(badCheck.invalidVariables, ['{db_password}']);

  const okCheck = frontMod.validateNotificationTemplate(
    'Oi {primeiro_nome} ({nome_cliente})! Pedido #{numero_pedido} ({modalidade}) - {status_pedido} em {nome_estabelecimento}, {endereco_estabelecimento}.'
  );
  assert.equal(okCheck.valid, true);

  const h = new IsolatedNotificationHarness();
  h.assistantConfig.order_status_notifications.templates.order_preparing =
    '🔥 E aí {primeiro_nome}! Seu lanche #{numero_pedido} ({modalidade}) entrou na chapa da {nome_estabelecimento}!';
  const o = h.createOrder({ orderNumber: 1024, customerName: 'João Pedro', deliveryType: 'delivery', status: 'preparing' });
  await h.processOutbox(o.id);
  assert.equal(
    h.sentTransportLog[0].text,
    '🔥 E aí João! Seu lanche #1024 (Delivery) entrou na chapa da Lanchonete Martins!'
  );
  pass(23, 'Mensagens personalizadas pelo proprietário');
}

// ============================================================================
// CENÁRIO 24 — Prevenção de envio duplicado (unique + cooldown de reenvio)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1025, status: 'preparing' });
  await h.processOutbox(o.id);
  // Tentar enfileirar novamente não cria segunda linha
  h._runOrderTrigger('UPDATE', 'confirmed', o);
  assert.equal(h.notifications.filter((n) => n.order_id === o.id).length, 1);
  // Reenvio manual imediato (< 60s) é bloqueado
  assert.throws(() => h.requeueNotification(o.id, h.notifications[0].id, 'Nando'), /60s|1 minuto/i);
  // Após 65s, reenvio manual autorizado funciona e incrementa resend_count
  h.advanceTimeMs(65_000);
  const rq = h.requeueNotification(o.id, h.notifications[0].id, 'Nando');
  assert.equal(rq.resend_count, 1);
  await h.processOutbox(o.id);
  assert.equal(h.sentTransportLog.length, 2);
  pass(24, 'Prevenção de envio duplicado');
}

// ============================================================================
// CENÁRIO 25 — Prevenção de notificações fora de ordem
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  h.transportMode = 'offline';
  const o = h.createOrder({ orderNumber: 1026, deliveryType: 'delivery', status: 'preparing' });
  await h.processOutbox(o.id); // order_preparing falhou e ficou pending
  // Pedido avança para out_for_delivery antes da retentativa de order_preparing
  h.transitionOrder(o.id, 'out_for_delivery', { autoDispatchDelivery: true });
  h.advanceTimeMs(40_000);
  h.transportMode = 'online';
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1);
  assert.equal(h.sentTransportLog.length, 1);
  assert.ok(h.sentTransportLog[0].text.includes('saiu para entrega'));
  const prepNotif = h.notifications.find((n) => n.event_type === 'order_preparing');
  assert.equal(prepNotif.status, 'skipped');
  assert.equal(prepNotif.skip_reason, 'superseded_by_newer_status');
  pass(25, 'Prevenção de notificações fora de ordem');
}

// ============================================================================
// CENÁRIO 26 — Falha na atualização do status no banco (zero falso sucesso)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1027, status: 'confirmed' });
  await h.processOutbox(o.id);
  h.dbFailNextTransition = true;
  assert.throws(() => h.transitionOrder(o.id, 'preparing'), /banco de dados/i);
  assert.equal(h.orders.get(o.id).status, 'confirmed');
  assert.equal(h.notifications.filter((n) => n.event_type === 'order_preparing').length, 0);

  // Confirma que AdminStoreContext.tsx aguarda o backend (Problema 1 corrigido)
  const storeCtxSrc = fs.readFileSync(
    path.join(rootDir, 'src/admin/contexts/AdminStoreContext.tsx'),
    'utf8'
  );
  assert.ok(
    storeCtxSrc.includes('const res = await adminBackendClient.updateOrderStatus('),
    'updateOrderStatus deve aguardar resposta real do backend antes de retornar sucesso'
  );
  pass(26, 'Falha na atualização do status no banco');
}

// ============================================================================
// CENÁRIO 27 — Recarregamento da página administrativa
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1028, status: 'preparing' });
  await h.processOutbox(o.id);
  assert.equal(h.sentTransportLog.length, 1);
  // Simula múltiplos recarregamentos / novas execuções do worker sobre o estado persistido
  await h.processOutbox(o.id);
  await h.processOutbox();
  assert.equal(h.sentTransportLog.length, 1);
  pass(27, 'Recarregamento da página administrativa');
}

// ============================================================================
// CENÁRIO 28 — Ausência de envio retroativo para pedidos antigos
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  // Pedido criado ANTES do rollout
  const oldRolloutOrder = h.createOrder({
    orderNumber: 900,
    status: 'confirmed',
    createdAtMs: h.rolloutAtMs - 60_000,
  });
  // Pedido com mais de 24h
  const veryOldOrder = h.createOrder({
    orderNumber: 899,
    status: 'preparing',
    createdAtMs: h.nowMs - 30 * 3600_000,
  });
  h.transitionOrder(oldRolloutOrder.id, 'preparing');
  h.transitionOrder(veryOldOrder.id, 'ready');
  const sum = await h.processOutbox();
  assert.equal(sum.sent, 0);
  assert.equal(h.notifications.length, 0);
  pass(28, 'Ausência de envio retroativo para pedidos antigos');
}

// ============================================================================
// CENÁRIO 29 — Transição de pending_confirmation para preparing (Problema 2)
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1029, deliveryType: 'delivery', status: 'pending_confirmation' });
  const tx = h.transitionOrder(o.id, 'preparing', {
    actorName: 'Nando',
    actorRole: 'owner',
    autoConfirm: true,
  });
  assert.deepEqual(tx.steps, ['confirmed', 'preparing']);
  assert.equal(h.orders.get(o.id).status, 'preparing');
  const hist = h.history.filter((x) => x.order_id === o.id);
  assert.equal(hist.length, 2);
  assert.equal(hist[0].new_status, 'confirmed');
  assert.equal(hist[1].new_status, 'preparing');
  const sum = await h.processOutbox(o.id);
  assert.equal(sum.sent, 1, 'Deve enviar apenas order_preparing, evitando rajada duplicada com order_received');
  assert.ok(h.sentTransportLog[0].text.includes('já está sendo preparado'));
  const recNotif = h.notifications.find((n) => n.event_type === 'order_received');
  assert.equal(recNotif.status, 'skipped');
  assert.equal(recNotif.skip_reason, 'superseded_by_newer_status');
  pass(29, 'Transição atômica pending_confirmation para preparing');
}

// ============================================================================
// CENÁRIO 30 — Garantia de que ready e out_for_delivery não gerem dois avisos
// ============================================================================
{
  const h = new IsolatedNotificationHarness();
  const o = h.createOrder({ orderNumber: 1030, deliveryType: 'delivery', status: 'preparing' });
  await h.processOutbox(o.id);
  // Mesmo em fluxo de dois cliques separados (preparing -> ready, depois ready -> out_for_delivery)
  h.transitionOrder(o.id, 'ready');
  await h.processOutbox(o.id);
  h.transitionOrder(o.id, 'out_for_delivery');
  await h.processOutbox(o.id);
  const dispatchedMsgs = h.sentTransportLog.filter((m) => m.text.includes('saiu para entrega'));
  assert.equal(dispatchedMsgs.length, 1);
  assert.equal(
    h.notifications.filter((n) => n.order_id === o.id && n.event_type === 'order_dispatched').length,
    1
  );
  pass(30, 'Garantia de que ready e out_for_delivery não gerem dois avisos');
}

// Verificação estrutural adicional da migration SQL e segurança
const sqlSrc = fs.readFileSync(
  path.join(rootDir, 'docs/sql/order_whatsapp_notifications_migration.sql'),
  'utf8'
);
assert.ok(sqlSrc.includes('UNIQUE (order_id, event_type)'), 'SQL deve impor constraint única (order_id, event_type)');
assert.ok(sqlSrc.includes('ENABLE ROW LEVEL SECURITY'), 'SQL deve habilitar RLS na outbox');
assert.ok(sqlSrc.includes('FOR UPDATE SKIP LOCKED'), 'SQL deve usar FOR UPDATE SKIP LOCKED');
assert.ok(sqlSrc.includes('PLANO DE ROLLBACK COMPLETO'), 'SQL deve conter plano de rollback');

assert.equal(passed.length, 30, 'Todos os 30 cenários obrigatórios devem passar');
console.log(`\n✅ TODOS OS ${passed.length}/30 CENÁRIOS OBRIGATÓRIOS PASSARAM COM SUCESSO!\n`);
for (const line of passed) {
  console.log(`  ✓ ${line}`);
}
