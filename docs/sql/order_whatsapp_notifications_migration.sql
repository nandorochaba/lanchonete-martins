-- ============================================================================
-- LANCHONETE MARTINS — NOTIFICAÇÕES AUTOMÁTICAS DE STATUS VIA WHATSAPP
-- Arquitetura: Transactional Outbox + Transição Atômica de Status (PostgreSQL)
-- Projeto Supabase: lanchonete-martins (kdkiyiavoihfrhttmzea)
-- Data: 2026-12-29
--
-- ATENÇÃO: NÃO APLICADA AUTOMATICAMENTE EM PRODUÇÃO.
-- Revise o impacto e o plano de rollback ao final do arquivo antes de executar.
--
-- RESUMO DE IMPACTO (ZERO ALTERAÇÃO DESTRUTIVA EM DADOS EXISTENTES):
-- 1. Nova tabela `public.order_customer_notifications` com constraint única
--    `(order_id, event_type)` garantindo idempotência absoluta por pedido/etapa.
-- 2. RLS habilitada com acesso restrito (anon bloqueado; authenticated leitura
--    apenas para owner/manager/attendant; escrita exclusiva via service_role).
-- 3. Trigger `trg_orders_enqueue_customer_notification` em `public.orders`
--    (AFTER INSERT OR UPDATE OF status):
--    - Nunca envia notificações retroativas para pedidos históricos (> 24h ou
--      já existentes sem nova transição).
--    - Nunca executa chamadas HTTP externas dentro da transação SQL.
--    - Cancela/ignora automaticamente notificações pendentes obsoletas quando
--      o pedido avança para uma etapa superior ou é cancelado.
-- 4. RPC `public.transition_order_status_atomic(...)`:
--    - Resolve transições encadeadas em uma única transação atômica com lock
--      `FOR UPDATE` (ex.: `pending_confirmation -> confirmed -> preparing`, e
--      delivery `preparing -> ready -> out_for_delivery`), gravando todo o
--      histórico em `order_status_history` sem duplicidade nem race condition.
-- 5. RPCs de processamento seguro da fila (FOR UPDATE SKIP LOCKED):
--    - `public.claim_order_customer_notifications(...)`
--    - `public.complete_order_customer_notification(...)`
--    - `public.reserve_order_notification_for_assistant(...)`
--    - `public.requeue_order_customer_notification(...)`
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Tabela Transactional Outbox: public.order_customer_notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_customer_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_number bigint NOT NULL,
  event_type text NOT NULL CHECK (
    event_type IN (
      'order_received',
      'order_preparing',
      'order_dispatched',
      'order_ready_for_pickup',
      'order_completed'
    )
  ),
  delivery_type text NOT NULL CHECK (delivery_type IN ('delivery', 'pickup')),
  target_status text NOT NULL CHECK (
    target_status IN (
      'pending_confirmation',
      'confirmed',
      'preparing',
      'ready',
      'out_for_delivery',
      'delivered',
      'cancelled'
    )
  ),
  recipient_phone text,
  message_body text,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'processing', 'sent', 'failed', 'skipped')
  ),
  skip_reason text,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  locked_by text,
  provider_message_id text,
  provider_delivery_status text CHECK (
    provider_delivery_status IS NULL
    OR provider_delivery_status IN ('sent', 'delivered', 'read')
  ),
  last_error text,
  triggered_by text NOT NULL DEFAULT 'db_trigger',
  resend_count integer NOT NULL DEFAULT 0 CHECK (resend_count >= 0),
  last_resent_at timestamptz,
  last_resent_by text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_order_customer_notifications_order_event UNIQUE (order_id, event_type)
);

CREATE INDEX IF NOT EXISTS idx_ocn_order_id
  ON public.order_customer_notifications (order_id, created_at);

CREATE INDEX IF NOT EXISTS idx_ocn_pending_queue
  ON public.order_customer_notifications (next_retry_at, created_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_ocn_processing_lock
  ON public.order_customer_notifications (locked_at)
  WHERE status = 'processing';

CREATE INDEX IF NOT EXISTS idx_ocn_provider_msg_id
  ON public.order_customer_notifications (provider_message_id)
  WHERE provider_message_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. RLS (Defesa em profundidade: escrita exclusiva via service_role)
-- ----------------------------------------------------------------------------
ALTER TABLE public.order_customer_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_roles_denied_order_customer_notifications"
  ON public.order_customer_notifications;
CREATE POLICY "client_roles_denied_order_customer_notifications"
  ON public.order_customer_notifications
  AS PERMISSIVE
  FOR ALL
  TO anon
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS "admin_select_order_customer_notifications"
  ON public.order_customer_notifications;
CREATE POLICY "admin_select_order_customer_notifications"
  ON public.order_customer_notifications
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (private.is_active_admin(ARRAY['owner'::text, 'manager'::text, 'attendant'::text]));

-- ----------------------------------------------------------------------------
-- 3. Funções auxiliares puras (estágios, telefone e configuração)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.order_notification_event_rank(p_event_type text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE p_event_type
    WHEN 'order_received' THEN 1
    WHEN 'order_preparing' THEN 2
    WHEN 'order_dispatched' THEN 3
    WHEN 'order_ready_for_pickup' THEN 3
    WHEN 'order_completed' THEN 4
    ELSE 0
  END;
$$;

CREATE OR REPLACE FUNCTION public.order_status_stage_rank(p_status text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE p_status
    WHEN 'pending_confirmation' THEN 0
    WHEN 'confirmed' THEN 1
    WHEN 'preparing' THEN 2
    WHEN 'ready' THEN 3
    WHEN 'out_for_delivery' THEN 3
    WHEN 'delivered' THEN 4
    WHEN 'cancelled' THEN 99
    ELSE 0
  END;
$$;

CREATE OR REPLACE FUNCTION public.normalize_br_customer_phone(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_raw text := btrim(COALESCE(p_raw, ''));
  v_digits text;
  v_local text;
  v_ddd integer;
BEGIN
  IF v_raw = '' OR position('@g.us' IN lower(v_raw)) > 0 THEN
    RETURN NULL;
  END IF;

  v_digits := regexp_replace(split_part(split_part(v_raw, '@', 1), ':', 1), '[^0-9]', '', 'g');
  IF v_digits = '' THEN
    RETURN NULL;
  END IF;

  IF left(v_digits, 2) = '55' AND length(v_digits) IN (12, 13) THEN
    v_local := substring(v_digits FROM 3);
  ELSIF length(v_digits) IN (10, 11) THEN
    v_local := v_digits;
    v_digits := '55' || v_digits;
  ELSE
    RETURN NULL;
  END IF;

  -- Rejeita sequências triviais (ex.: 00000000000 ou 99999999999) e DDD inválido
  IF v_local ~ '^(\d)\1+$' THEN
    RETURN NULL;
  END IF;

  v_ddd := left(v_local, 2)::integer;
  IF v_ddd < 11 OR v_ddd > 99 THEN
    RETURN NULL;
  END IF;

  RETURN v_digits;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Marca timestamp de rollout em assistant_config (evita envio retroativo)
-- ----------------------------------------------------------------------------
UPDATE public.restaurant_private_settings
SET
  assistant_config = COALESCE(assistant_config, '{}'::jsonb) ||
    CASE
      WHEN COALESCE(assistant_config, '{}'::jsonb) ? 'order_status_notifications_rollout_at'
        THEN '{}'::jsonb
      ELSE jsonb_build_object('order_status_notifications_rollout_at', to_jsonb(now()))
    END,
  updated_at = now()
WHERE id = 1;

-- ----------------------------------------------------------------------------
-- 5. Trigger Transactional Outbox em public.orders
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_fn_orders_enqueue_customer_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cfg jsonb;
  v_notif_cfg jsonb;
  v_rollout_at timestamptz;
  v_master_enabled boolean := true;
  v_event_enabled boolean := true;
  v_event_type text := NULL;
  v_stage_rank integer := 0;
  v_phone text;
  v_skip_reason text := NULL;
  v_kitchen_phone text;
BEGIN
  -- Em UPDATE, dispara somente quando o status realmente mudou
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  -- Nunca enfileira notificações retroativas para pedidos antigos (> 24h)
  IF NEW.created_at < now() - interval '24 hours' THEN
    RETURN NEW;
  END IF;

  SELECT assistant_config INTO v_cfg
  FROM public.restaurant_private_settings
  WHERE id = 1;

  v_cfg := COALESCE(v_cfg, '{}'::jsonb);

  -- Respeita timestamp de rollout: pedidos criados antes da implantação não recebem avisos retroativos
  IF (v_cfg ? 'order_status_notifications_rollout_at') THEN
    BEGIN
      v_rollout_at := (v_cfg ->> 'order_status_notifications_rollout_at')::timestamptz;
      IF v_rollout_at IS NOT NULL AND NEW.created_at < v_rollout_at THEN
        RETURN NEW;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_rollout_at := NULL;
    END;
  END IF;

  -- Pedido cancelado: ignora todas as notificações pendentes/falhas futuras
  IF NEW.status = 'cancelled' THEN
    UPDATE public.order_customer_notifications
    SET
      status = 'skipped',
      skip_reason = 'order_cancelled',
      locked_at = NULL,
      locked_by = NULL,
      updated_at = now()
    WHERE order_id = NEW.id
      AND status IN ('pending', 'failed');
    RETURN NEW;
  END IF;

  -- Mapeamento determinístico de (status, delivery_type) -> event_type
  IF NEW.status = 'confirmed' THEN
    v_event_type := 'order_received';
  ELSIF NEW.status = 'preparing' THEN
    v_event_type := 'order_preparing';
  ELSIF NEW.status = 'ready' AND NEW.delivery_type = 'delivery' THEN
    v_event_type := 'order_dispatched';
  ELSIF NEW.status = 'out_for_delivery' AND NEW.delivery_type = 'delivery' THEN
    -- Mesmo event_type de ready (delivery): UNIQUE(order_id, event_type) impede 2 mensagens
    v_event_type := 'order_dispatched';
  ELSIF NEW.status = 'ready' AND NEW.delivery_type = 'pickup' THEN
    v_event_type := 'order_ready_for_pickup';
  ELSIF NEW.status = 'delivered' THEN
    v_event_type := 'order_completed';
  ELSE
    RETURN NEW;
  END IF;

  v_stage_rank := public.order_notification_event_rank(v_event_type);

  -- Marca notificações pendentes/falhas de etapas anteriores como superadas
  UPDATE public.order_customer_notifications
  SET
    status = 'skipped',
    skip_reason = 'superseded_by_newer_status',
    locked_at = NULL,
    locked_by = NULL,
    updated_at = now()
  WHERE order_id = NEW.id
    AND status IN ('pending', 'failed')
    AND public.order_notification_event_rank(event_type) < v_stage_rank;

  -- Verifica preferências salvas em assistant_config.order_status_notifications
  v_notif_cfg := COALESCE(v_cfg -> 'order_status_notifications', '{}'::jsonb);
  IF jsonb_typeof(v_notif_cfg) = 'object' THEN
    IF v_notif_cfg ? 'enabled' THEN
      v_master_enabled := COALESCE((v_notif_cfg ->> 'enabled')::boolean, true);
    END IF;
    IF v_notif_cfg ? 'events' AND jsonb_typeof(v_notif_cfg -> 'events') = 'object' THEN
      IF (v_notif_cfg -> 'events') ? v_event_type THEN
        v_event_enabled := COALESCE(((v_notif_cfg -> 'events') ->> v_event_type)::boolean, true);
      END IF;
    END IF;
  END IF;

  v_phone := public.normalize_br_customer_phone(NEW.customer_phone);
  v_kitchen_phone := public.normalize_br_customer_phone(v_cfg ->> 'kitchen_whatsapp_phone');

  IF NOT v_master_enabled OR NOT v_event_enabled THEN
    v_skip_reason := 'disabled_by_settings';
  ELSIF btrim(COALESCE(NEW.customer_phone, '')) = '' THEN
    v_skip_reason := 'missing_phone';
  ELSIF v_phone IS NULL THEN
    v_skip_reason := 'invalid_phone';
  ELSIF v_kitchen_phone IS NOT NULL AND public.phones_match_br(v_phone, v_kitchen_phone) THEN
    -- Proteção extra: nunca disparar notificação de cliente para o telefone da cozinha
    v_skip_reason := 'kitchen_phone_blocked';
  END IF;

  INSERT INTO public.order_customer_notifications (
    order_id,
    order_number,
    event_type,
    delivery_type,
    target_status,
    recipient_phone,
    status,
    skip_reason,
    next_retry_at,
    triggered_by
  ) VALUES (
    NEW.id,
    NEW.order_number,
    v_event_type,
    NEW.delivery_type,
    NEW.status,
    v_phone,
    CASE WHEN v_skip_reason IS NULL THEN 'pending' ELSE 'skipped' END,
    v_skip_reason,
    now(),
    CASE WHEN TG_OP = 'INSERT' THEN 'order_insert' ELSE 'status_update' END
  )
  ON CONFLICT (order_id, event_type) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_fn_orders_enqueue_customer_notification() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trg_fn_orders_enqueue_customer_notification() TO service_role;

DROP TRIGGER IF EXISTS trg_orders_enqueue_customer_notification ON public.orders;
CREATE TRIGGER trg_orders_enqueue_customer_notification
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_orders_enqueue_customer_notification();

-- ----------------------------------------------------------------------------
-- 6. RPC Atômica de Transição de Status (Resolve Problema 2 + Cenário A)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.transition_order_status_atomic(
  p_order_id uuid,
  p_target_status text,
  p_note text DEFAULT NULL,
  p_actor_name text DEFAULT 'Operador',
  p_actor_role text DEFAULT 'owner',
  p_auto_confirm boolean DEFAULT false,
  p_auto_dispatch_delivery boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_current text;
  v_steps text[] := ARRAY[]::text[];
  v_step text;
  v_prev text;
  v_step_note text;
  v_clean_actor text := LEFT(COALESCE(NULLIF(btrim(p_actor_name), ''), 'Operador'), 120);
  v_clean_note text := NULLIF(LEFT(btrim(COALESCE(p_note, '')), 300), '');
  v_needs_kitchen boolean := false;
BEGIN
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Identificador de pedido inválido.';
  END IF;

  IF p_actor_role NOT IN ('owner', 'manager', 'attendant', 'kitchen') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil de acesso inválido.';
  END IF;

  IF p_target_status NOT IN (
    'pending_confirmation',
    'confirmed',
    'preparing',
    'ready',
    'out_for_delivery',
    'delivered',
    'cancelled'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Status de destino inválido.';
  END IF;

  -- Lock exclusivo na linha do pedido: elimina race conditions entre dois operadores
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Pedido não encontrado.';
  END IF;

  v_current := v_order.status;

  -- Idempotência: se o pedido já está exatamente no status solicitado, não duplica histórico nem aviso
  IF v_current = p_target_status THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'delivery_type', v_order.delivery_type,
      'previous_status', v_current,
      'final_status', v_current,
      'steps', '[]'::jsonb,
      'needs_kitchen_dispatch', false
    );
  END IF;

  -- Bloqueio de modalidade: retirada nunca vai para out_for_delivery
  IF p_target_status = 'out_for_delivery' AND v_order.delivery_type = 'pickup' THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Pedido de retirada no balcão não pode ir para entrega.';
  END IF;

  -- Monta a sequência legal de etapas respeitando a máquina de estados e RBAC
  IF v_current = 'pending_confirmation' AND p_target_status = 'preparing' AND p_auto_confirm THEN
    -- Problema 2: clique único em "Iniciar Preparo" para pedido pending_confirmation
    IF p_actor_role NOT IN ('owner', 'manager', 'attendant') THEN
      RAISE EXCEPTION USING ERRCODE = '42501',
        MESSAGE = 'Seu perfil não tem permissão para confirmar pedidos pendentes.';
    END IF;
    v_steps := ARRAY['confirmed', 'preparing'];
    v_needs_kitchen := true;

  ELSIF v_current = 'preparing'
    AND v_order.delivery_type = 'delivery'
    AND p_auto_dispatch_delivery
    AND p_target_status IN ('ready', 'out_for_delivery')
  THEN
    -- Cenário A (Delivery): "Marcar Pronto" libera automaticamente para entrega
    -- Preserva histórico completo: preparing -> ready -> out_for_delivery
    v_steps := ARRAY['ready', 'out_for_delivery'];

  ELSE
    -- Transição unitária padrão (máquina de estados estrita)
    IF NOT (
      (v_current = 'pending_confirmation' AND p_target_status IN ('confirmed', 'cancelled'))
      OR (v_current = 'confirmed' AND p_target_status IN ('preparing', 'cancelled'))
      OR (v_current = 'preparing' AND p_target_status IN ('ready', 'cancelled'))
      OR (v_current = 'ready' AND p_target_status IN ('out_for_delivery', 'delivered', 'cancelled'))
      OR (v_current = 'out_for_delivery' AND p_target_status IN ('delivered', 'cancelled'))
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023',
        MESSAGE = 'Alteração de status não permitida para este pedido.';
    END IF;

    -- Validação RBAC por perfil
    IF p_actor_role = 'kitchen' THEN
      IF NOT (
        (v_current = 'confirmed' AND p_target_status = 'preparing')
        OR (v_current = 'preparing' AND p_target_status = 'ready')
        OR (v_current = 'ready' AND p_target_status = 'out_for_delivery' AND v_order.delivery_type = 'delivery')
        OR (v_current = 'ready' AND p_target_status = 'delivered' AND v_order.delivery_type = 'pickup')
      ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501',
          MESSAGE = 'Seu perfil da cozinha não tem permissão para mover o pedido para este status.';
      END IF;
    ELSIF p_actor_role = 'attendant' THEN
      IF p_target_status = 'cancelled' AND v_current NOT IN ('pending_confirmation', 'confirmed') THEN
        RAISE EXCEPTION USING ERRCODE = '42501',
          MESSAGE = 'Seu perfil não tem permissão para cancelar pedidos já em preparo ou entrega.';
      END IF;
    END IF;

    v_steps := ARRAY[p_target_status];
    IF p_target_status = 'confirmed' THEN
      v_needs_kitchen := true;
    END IF;
  END IF;

  -- Executa todas as etapas atomicamente na mesma transação
  v_prev := v_current;
  FOREACH v_step IN ARRAY v_steps LOOP
    UPDATE public.orders
    SET
      status = v_step,
      updated_at = now()
    WHERE id = v_order.id;

    IF v_step = 'confirmed' AND array_length(v_steps, 1) > 1 THEN
      v_step_note := 'Confirmado automaticamente ao iniciar o preparo';
    ELSIF v_step = 'ready' AND array_length(v_steps, 1) > 1 THEN
      v_step_note := 'Pedido finalizado na cozinha';
    ELSIF v_step = 'out_for_delivery' AND array_length(v_steps, 1) > 1 THEN
      v_step_note := COALESCE(v_clean_note, 'Pedido pronto e liberado para entrega');
    ELSE
      v_step_note := COALESCE(v_clean_note, 'Alterado no painel por ' || v_clean_actor);
    END IF;

    INSERT INTO public.order_status_history (
      order_id,
      old_status,
      new_status,
      note,
      changed_by
    ) VALUES (
      v_order.id,
      v_prev,
      v_step,
      v_step_note,
      v_clean_actor
    );

    v_prev := v_step;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'delivery_type', v_order.delivery_type,
    'previous_status', v_current,
    'final_status', v_prev,
    'steps', to_jsonb(v_steps),
    'needs_kitchen_dispatch', v_needs_kitchen
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean)
  TO service_role;

-- ----------------------------------------------------------------------------
-- 7. RPCs de Reserva, Claim Concorrente, Conclusão e Reenvio da Outbox
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_order_notification_for_assistant(
  p_order_id uuid,
  p_event_type text DEFAULT 'order_received'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_row public.order_customer_notifications%ROWTYPE;
  v_phone text;
BEGIN
  IF p_order_id IS NULL OR p_event_type <> 'order_received' THEN
    RETURN jsonb_build_object('ok', false, 'reserved', false);
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reserved', false);
  END IF;

  v_phone := public.normalize_br_customer_phone(v_order.customer_phone);

  INSERT INTO public.order_customer_notifications (
    order_id,
    order_number,
    event_type,
    delivery_type,
    target_status,
    recipient_phone,
    status,
    attempt_count,
    locked_at,
    locked_by,
    triggered_by
  ) VALUES (
    v_order.id,
    v_order.order_number,
    p_event_type,
    v_order.delivery_type,
    'confirmed',
    v_phone,
    'processing',
    1,
    now(),
    'martins-assistant',
    'assistant_confirmation'
  )
  ON CONFLICT (order_id, event_type) DO NOTHING
  RETURNING * INTO v_row;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'reserved', true, 'notification_id', v_row.id);
  END IF;

  SELECT * INTO v_row
  FROM public.order_customer_notifications
  WHERE order_id = p_order_id AND event_type = p_event_type;

  RETURN jsonb_build_object(
    'ok', true,
    'reserved', false,
    'notification_id', v_row.id,
    'existing_status', v_row.status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_order_notification_for_assistant(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_order_notification_for_assistant(uuid, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.claim_order_customer_notifications(
  p_order_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 10,
  p_worker_id text DEFAULT 'martins-worker'
)
RETURNS TABLE (
  id uuid,
  order_id uuid,
  order_number bigint,
  event_type text,
  delivery_type text,
  target_status text,
  recipient_phone text,
  attempt_count integer,
  max_attempts integer,
  last_error text,
  locked_at timestamptz,
  created_at timestamptz,
  customer_name text,
  current_order_status text,
  current_delivery_type text,
  order_created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 10), 50));
  v_worker text := LEFT(COALESCE(NULLIF(btrim(p_worker_id), ''), 'martins-worker'), 80);
BEGIN
  -- Recupera locks órfãos caso uma Edge Function tenha sofrido timeout/crash
  UPDATE public.order_customer_notifications
  SET
    status = 'pending',
    locked_at = NULL,
    locked_by = NULL,
    last_error = COALESCE(last_error, 'timeout_ambiguous_lock_recovered'),
    updated_at = now()
  WHERE status = 'processing'
    AND locked_at < now() - interval '2 minutes';

  RETURN QUERY
  WITH candidate_ids AS (
    SELECT n.id
    FROM public.order_customer_notifications n
    WHERE n.status = 'pending'
      AND n.next_retry_at <= now()
      AND (p_order_id IS NULL OR n.order_id = p_order_id)
    ORDER BY n.created_at ASC
    LIMIT v_limit
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.order_customer_notifications n
    SET
      status = 'processing',
      locked_at = now(),
      locked_by = v_worker,
      attempt_count = n.attempt_count + 1,
      updated_at = now()
    FROM candidate_ids c
    WHERE n.id = c.id
    RETURNING n.*
  )
  SELECT
    cl.id,
    cl.order_id,
    cl.order_number,
    cl.event_type,
    cl.delivery_type,
    cl.target_status,
    cl.recipient_phone,
    cl.attempt_count,
    cl.max_attempts,
    cl.last_error,
    cl.locked_at,
    cl.created_at,
    o.customer_name,
    o.status AS current_order_status,
    o.delivery_type AS current_delivery_type,
    o.created_at AS order_created_at
  FROM claimed cl
  JOIN public.orders o ON o.id = cl.order_id
  ORDER BY cl.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_order_customer_notifications(uuid, integer, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_order_customer_notifications(uuid, integer, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.complete_order_customer_notification(
  p_notification_id uuid,
  p_status text,
  p_message_body text DEFAULT NULL,
  p_provider_message_id text DEFAULT NULL,
  p_error text DEFAULT NULL,
  p_skip_reason text DEFAULT NULL,
  p_next_retry_at timestamptz DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_notification_id IS NULL OR p_status NOT IN ('pending', 'sent', 'failed', 'skipped') THEN
    RETURN false;
  END IF;

  UPDATE public.order_customer_notifications
  SET
    status = p_status,
    message_body = COALESCE(p_message_body, message_body),
    provider_message_id = COALESCE(NULLIF(btrim(COALESCE(p_provider_message_id, '')), ''), provider_message_id),
    provider_delivery_status = CASE
      WHEN p_status = 'sent' THEN COALESCE(provider_delivery_status, 'sent')
      ELSE provider_delivery_status
    END,
    last_error = CASE WHEN p_status = 'sent' THEN NULL ELSE LEFT(COALESCE(p_error, ''), 400) END,
    skip_reason = CASE WHEN p_status = 'skipped' THEN LEFT(COALESCE(p_skip_reason, 'skipped'), 120) ELSE skip_reason END,
    next_retry_at = CASE WHEN p_status = 'pending' THEN COALESCE(p_next_retry_at, now() + interval '30 seconds') ELSE next_retry_at END,
    sent_at = CASE WHEN p_status = 'sent' THEN COALESCE(sent_at, now()) ELSE sent_at END,
    locked_at = NULL,
    locked_by = NULL,
    updated_at = now()
  WHERE id = p_notification_id;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_order_customer_notification(uuid, text, text, text, text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_order_customer_notification(uuid, text, text, text, text, text, timestamptz)
  TO service_role;

CREATE OR REPLACE FUNCTION public.requeue_order_customer_notification(
  p_order_id uuid,
  p_notification_id uuid,
  p_actor_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_notif public.order_customer_notifications%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_phone text;
BEGIN
  SELECT * INTO v_notif
  FROM public.order_customer_notifications
  WHERE id = p_notification_id AND order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Notificação não encontrada para este pedido.';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Pedido não encontrado.';
  END IF;

  IF v_order.status = 'cancelled' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Não é permitido reenviar notificações de pedidos cancelados.';
  END IF;

  IF public.order_status_stage_rank(v_order.status) > public.order_notification_event_rank(v_notif.event_type) THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Esta notificação já foi superada por uma etapa mais avançada do pedido.';
  END IF;

  IF v_notif.status = 'processing' AND v_notif.locked_at > now() - interval '1 minute' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Esta notificação já está em processamento agora.';
  END IF;

  -- Proteção contra duplo clique acidental em reenvio já concluído (< 60s)
  IF v_notif.status = 'sent' AND v_notif.sent_at IS NOT NULL AND v_notif.sent_at > now() - interval '60 seconds' THEN
    RAISE EXCEPTION USING ERRCODE = '22023',
      MESSAGE = 'Esta mensagem acabou de ser enviada. Aguarde 1 minuto antes de reenviar novamente.';
  END IF;

  v_phone := public.normalize_br_customer_phone(v_order.customer_phone);
  IF v_phone IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'O pedido não possui um telefone WhatsApp válido.';
  END IF;

  UPDATE public.order_customer_notifications
  SET
    recipient_phone = v_phone,
    status = 'pending',
    skip_reason = NULL,
    last_error = NULL,
    attempt_count = 0,
    next_retry_at = now(),
    locked_at = NULL,
    locked_by = NULL,
    resend_count = resend_count + 1,
    last_resent_at = now(),
    last_resent_by = LEFT(COALESCE(NULLIF(btrim(p_actor_name), ''), 'Operador'), 120),
    updated_at = now()
  WHERE id = v_notif.id;

  RETURN jsonb_build_object(
    'ok', true,
    'notification_id', v_notif.id,
    'event_type', v_notif.event_type,
    'resend_count', v_notif.resend_count + 1
  );
END;
$$;

REVOKE ALL ON FUNCTION public.requeue_order_customer_notification(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.requeue_order_customer_notification(uuid, uuid, text)
  TO service_role;

COMMIT;

-- ============================================================================
-- OPCIONAL: AGENDAMENTO AUTOMÁTICO DE RETENTATIVAS (pg_cron + pg_net)
-- Execute apenas se pg_cron e pg_net estiverem ativos no Supabase e após
-- configurar o secret NOTIFICATIONS_CRON_SECRET na Edge Function martins-admin.
-- ============================================================================
/*
SELECT cron.schedule(
  'martins-process-order-notifications',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://kdkiyiavoihfrhttmzea.supabase.co/functions/v1/martins-admin/notifications/process',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<SUBSTITUIR_PELO_SECRET_NOTIFICATIONS_CRON_SECRET>'
    ),
    body := '{"limit":15}'::jsonb
  );
  $$
);
*/

-- ============================================================================
-- PLANO DE ROLLBACK COMPLETO (executar apenas se necessário reverter)
-- Preserva 100% dos pedidos, histórico de pedidos e conversas existentes.
-- ============================================================================
/*
BEGIN;
  DROP TRIGGER IF EXISTS trg_orders_enqueue_customer_notification ON public.orders;
  DROP FUNCTION IF EXISTS public.trg_fn_orders_enqueue_customer_notification();
  DROP FUNCTION IF EXISTS public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean);
  DROP FUNCTION IF EXISTS public.reserve_order_notification_for_assistant(uuid, text);
  DROP FUNCTION IF EXISTS public.claim_order_customer_notifications(uuid, integer, text);
  DROP FUNCTION IF EXISTS public.complete_order_customer_notification(uuid, text, text, text, text, text, timestamptz);
  DROP FUNCTION IF EXISTS public.requeue_order_customer_notification(uuid, uuid, text);
  DROP FUNCTION IF EXISTS public.order_notification_event_rank(text);
  DROP FUNCTION IF EXISTS public.order_status_stage_rank(text);
  DROP FUNCTION IF EXISTS public.normalize_br_customer_phone(text);
  DROP TABLE IF EXISTS public.order_customer_notifications;
COMMIT;
*/
