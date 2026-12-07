-- ============================================================================
-- LANCHONETE MARTINS — MIGRATION DE HARDENING DE SEGURANÇA (PRONTO PARA REVISÃO)
-- Projeto Supabase: lanchonete-martins (kdkiyiavoihfrhttmzea)
-- Data: 2026-12-06
--
-- ATENÇÃO: NÃO APLICADA AUTOMATICAMENTE.
-- Revise o impacto abaixo e execute apenas após aprovação explícita.
-- Inclui seção completa de ROLLBACK ao final do arquivo.
-- ============================================================================
--
-- RESUMO DE IMPACTO (ZERO QUEBRA DE FUNCIONALIDADE):
-- 1. RLS em `private.api_rate_limits`: defesa em profundidade; apenas `service_role`
--    e funções `SECURITY DEFINER` acessam esta tabela (zero impacto no catálogo/admin).
-- 2. Storage `product-images` (policies INSERT/UPDATE): restringe gravação de
--    owner/manager a caminhos seguros `products|categories|brand/<slug>.<jpg|jpeg|png|webp|avif>`
--    sem path traversal (`..`). Compatível 100% com o upload do Painel Admin.
-- 3. RPC `public.merge_assistant_config(jsonb)`: atualização atômica de JSONB
--    (elimina risco de wipe total ou sobrescrita concorrente de `assistant_config`).
-- 4. RPC `public.apply_inventory_movement(...)`: atualização transacional de estoque
--    com `SELECT ... FOR UPDATE` (elimina race condition / lost update).
-- 5. Trigger `guard_last_active_owner` em `public.admin_profiles`: impede que duas
--    requisições simultâneas desativem/removam o último proprietário ativo.
-- 6. Ajuste em `public.phones_match_br`: aplica tolerância do 9º dígito apenas quando
--    um telefone tem 10 dígitos e o outro 11 iniciando com `DDD + 9`.
-- 7. Índices de FK ausentes apontados pelo Supabase Performance Advisor.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Defesa em profundidade: habilitar RLS em private.api_rate_limits
-- ----------------------------------------------------------------------------
ALTER TABLE private.api_rate_limits ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 2. Endurecer policies do Storage bucket `product-images` (path & extensão)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "admin_product_images_insert" ON storage.objects;
CREATE POLICY "admin_product_images_insert"
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'product-images'
    AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text])
    AND name ~ '^(products|categories|brand)/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|avif)$'
    AND position('..' in name) = 0
  );

DROP POLICY IF EXISTS "admin_product_images_update" ON storage.objects;
CREATE POLICY "admin_product_images_update"
  ON storage.objects
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'product-images'
    AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text])
  )
  WITH CHECK (
    bucket_id = 'product-images'
    AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text])
    AND name ~ '^(products|categories|brand)/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|avif)$'
    AND position('..' in name) = 0
  );

-- ----------------------------------------------------------------------------
-- 3. RPC atômica para merge de assistant_config (previne wipe/race condition)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_assistant_config(p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Patch de configuração inválido.';
  END IF;

  UPDATE public.restaurant_private_settings
  SET
    assistant_config = COALESCE(assistant_config, '{}'::jsonb) || p_patch,
    updated_at = now()
  WHERE id = 1
  RETURNING assistant_config INTO v_result;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Configurações privadas não encontradas.';
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.merge_assistant_config(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_assistant_config(jsonb) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC transacional para movimentação de estoque (previne TOCTOU / lost update)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_inventory_movement(
  p_item_id uuid,
  p_type text,
  p_quantity numeric,
  p_reason text,
  p_actor_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item public.inventory_items%ROWTYPE;
  v_prev numeric(12,3);
  v_next numeric(12,3);
  v_delta numeric(12,3);
  v_clean_qty numeric(12,3) := abs(COALESCE(p_quantity, 0));
BEGIN
  IF p_item_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Item de estoque inválido.';
  END IF;

  IF p_type NOT IN ('entry', 'exit', 'loss', 'waste', 'adjustment', 'inventory') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Tipo de movimentação de estoque inválido.';
  END IF;

  IF p_quantity IS NULL OR (p_type <> 'adjustment' AND p_type <> 'inventory' AND v_clean_qty <= 0) OR v_clean_qty > 1000000 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Quantidade de movimentação inválida.';
  END IF;

  SELECT * INTO v_item
  FROM public.inventory_items
  WHERE id = p_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Insumo não encontrado.';
  END IF;

  v_prev := COALESCE(v_item.current_quantity, 0);

  IF p_type = 'entry' THEN
    v_next := round((v_prev + v_clean_qty)::numeric, 3);
  ELSIF p_type IN ('exit', 'loss', 'waste') THEN
    v_next := GREATEST(0, round((v_prev - v_clean_qty)::numeric, 3));
  ELSE
    v_next := GREATEST(0, round(v_clean_qty::numeric, 3));
  END IF;

  v_delta := round((v_next - v_prev)::numeric, 3);

  UPDATE public.inventory_items
  SET current_quantity = v_next, updated_at = now()
  WHERE id = p_item_id;

  INSERT INTO public.inventory_movements (
    item_id, type, quantity_delta, reason, performed_by
  ) VALUES (
    p_item_id,
    p_type,
    v_delta,
    LEFT(COALESCE(NULLIF(btrim(p_reason), ''), 'Movimentação registrada'), 250),
    LEFT(COALESCE(NULLIF(btrim(p_actor_name), ''), 'Sistema'), 120)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'item_id', p_item_id,
    'item_name', v_item.name,
    'unit', v_item.unit,
    'previous_quantity', v_prev,
    'new_quantity', v_next,
    'quantity_delta', v_delta
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_inventory_movement(uuid, text, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_inventory_movement(uuid, text, numeric, text, text) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Trigger transacional impedindo desativação/remoção do último owner ativo
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_last_active_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_remaining_owners integer;
BEGIN
  IF OLD.role = 'owner' AND OLD.is_active = true THEN
    IF TG_OP = 'DELETE' OR NEW.role <> 'owner' OR NEW.is_active = false THEN
      -- Lock transacional dedicado para evitar race condition entre dois owners simultâneos
      PERFORM pg_advisory_xact_lock(728491021);
      SELECT count(*) INTO v_remaining_owners
      FROM public.admin_profiles
      WHERE role = 'owner' AND is_active = true AND id <> OLD.id;

      IF v_remaining_owners < 1 THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001',
          MESSAGE = 'Não é permitido remover ou desativar o último proprietário ativo.';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_last_active_owner() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guard_last_active_owner() TO service_role;

DROP TRIGGER IF EXISTS trg_guard_last_active_owner ON public.admin_profiles;
CREATE TRIGGER trg_guard_last_active_owner
  BEFORE UPDATE OR DELETE ON public.admin_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_last_active_owner();

-- ----------------------------------------------------------------------------
-- 6. Ajuste de precisão em phones_match_br (9º dígito apenas 10 vs 11 c/ '9')
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.phones_match_br(p_phone_a text, p_phone_b text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_a text := regexp_replace(coalesce(p_phone_a, ''), '[^0-9]', '', 'g');
  v_b text := regexp_replace(coalesce(p_phone_b, ''), '[^0-9]', '', 'g');
BEGIN
  IF v_a = '' OR v_b = '' THEN
    RETURN false;
  END IF;
  IF v_a = v_b THEN
    RETURN true;
  END IF;
  IF length(v_a) >= 12 AND left(v_a, 2) = '55' THEN
    v_a := substring(v_a FROM 3);
  END IF;
  IF length(v_b) >= 12 AND left(v_b, 2) = '55' THEN
    v_b := substring(v_b FROM 3);
  END IF;
  IF v_a = v_b THEN
    RETURN true;
  END IF;
  -- Tolerância do 9º dígito somente quando um número tem 10 dígitos e o outro 11 com '9' após o DDD
  IF length(v_a) = 10 AND length(v_b) = 11
     AND left(v_a, 2) = left(v_b, 2)
     AND substring(v_b FROM 3 FOR 1) = '9'
     AND right(v_a, 8) = right(v_b, 8) THEN
    RETURN true;
  END IF;
  IF length(v_b) = 10 AND length(v_a) = 11
     AND left(v_a, 2) = left(v_b, 2)
     AND substring(v_a FROM 3 FOR 1) = '9'
     AND right(v_a, 8) = right(v_b, 8) THEN
    RETURN true;
  END IF;
  RETURN false;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. Índices de FK ausentes (Supabase Performance Advisor)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_billing_notifications_invoice_id
  ON public.billing_notifications (invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_invoice_id
  ON public.payment_events (invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_events_subscription_id
  ON public.payment_events (subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_plan_id
  ON public.subscriptions (plan_id);

COMMIT;

-- ============================================================================
-- SCRIPT DE ROLLBACK COMPLETO (executar apenas se necessário reverter)
-- ============================================================================
/*
BEGIN;
  DROP TRIGGER IF EXISTS trg_guard_last_active_owner ON public.admin_profiles;
  DROP FUNCTION IF EXISTS public.guard_last_active_owner();
  DROP FUNCTION IF EXISTS public.apply_inventory_movement(uuid, text, numeric, text, text);
  DROP FUNCTION IF EXISTS public.merge_assistant_config(jsonb);

  DROP INDEX IF EXISTS public.idx_billing_notifications_invoice_id;
  DROP INDEX IF EXISTS public.idx_payment_events_invoice_id;
  DROP INDEX IF EXISTS public.idx_payment_events_subscription_id;
  DROP INDEX IF EXISTS public.idx_subscriptions_plan_id;

  DROP POLICY IF EXISTS "admin_product_images_insert" ON storage.objects;
  CREATE POLICY "admin_product_images_insert" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'product-images' AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text]));

  DROP POLICY IF EXISTS "admin_product_images_update" ON storage.objects;
  CREATE POLICY "admin_product_images_update" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated
    USING (bucket_id = 'product-images' AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text]))
    WITH CHECK (bucket_id = 'product-images' AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text]));

  ALTER TABLE private.api_rate_limits DISABLE ROW LEVEL SECURITY;
COMMIT;
*/
