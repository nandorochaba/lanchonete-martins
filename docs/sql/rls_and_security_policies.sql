-- ============================================================================
-- LANCHONETE MARTINS — SNAPSHOT OFICIAL DE RLS, POLÍTICAS E RATE LIMITER
-- Extraído diretamente do PostgreSQL de produção (Supabase)
-- Atualizado em: 2026-11-27
-- ============================================================================

-- 1. Schema privado e função auxiliar de validação de admin ativo
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.is_active_admin(allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = ANY(allowed_roles))
    AND EXISTS (
      SELECT 1
      FROM public.admin_profiles ap
      WHERE ap.auth_user_id = (SELECT auth.uid())
        AND ap.is_active = true
        AND ap.role = ANY(allowed_roles)
    );
$$;
REVOKE ALL ON FUNCTION private.is_active_admin(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_active_admin(text[]) TO authenticated;

-- 2. Rate limiter distribuído para endpoints públicos (POST /orders)
CREATE TABLE IF NOT EXISTS private.api_rate_limits (
  bucket_key text PRIMARY KEY,
  hit_count integer NOT NULL DEFAULT 1,
  reset_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_api_rate_limits_reset_at ON private.api_rate_limits (reset_at);
REVOKE ALL ON TABLE private.api_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_api_rate_limit(
  p_bucket_key text,
  p_max_hits integer,
  p_window_seconds integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_hits integer;
  v_reset timestamptz;
  v_retry integer;
BEGIN
  IF p_bucket_key IS NULL OR length(trim(p_bucket_key)) = 0 OR p_max_hits <= 0 OR p_window_seconds <= 0 THEN
    RETURN jsonb_build_object('allowed', false, 'hit_count', 0, 'limit', p_max_hits, 'retry_after', 60);
  END IF;

  INSERT INTO private.api_rate_limits (bucket_key, hit_count, reset_at)
  VALUES (p_bucket_key, 1, v_now + make_interval(secs => p_window_seconds))
  ON CONFLICT (bucket_key) DO UPDATE
    SET hit_count = CASE
          WHEN private.api_rate_limits.reset_at <= v_now THEN 1
          ELSE private.api_rate_limits.hit_count + 1
        END,
        reset_at = CASE
          WHEN private.api_rate_limits.reset_at <= v_now THEN v_now + make_interval(secs => p_window_seconds)
          ELSE private.api_rate_limits.reset_at
        END
  RETURNING hit_count, reset_at INTO v_hits, v_reset;

  IF random() < 0.05 THEN
    DELETE FROM private.api_rate_limits WHERE reset_at < v_now - interval '1 hour';
  END IF;

  v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_reset - v_now)))::integer);
  RETURN jsonb_build_object(
    'allowed', v_hits <= p_max_hits,
    'hit_count', v_hits,
    'limit', p_max_hits,
    'retry_after', v_retry
  );
END;
$$;
REVOKE ALL ON FUNCTION public.check_api_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_api_rate_limit(text, integer, integer) TO service_role;

-- 3. RLS obrigatório em todas as tabelas do schema public
ALTER TABLE public.addons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_closings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_addons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_addon_group_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_addon_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_private_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_public_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

-- 4. Políticas RLS ativas (public e storage)
CREATE POLICY "public_read_active_addons" ON public.addons AS PERMISSIVE FOR SELECT TO anon,authenticated USING (is_active);
CREATE POLICY "client_roles_denied_admin_profiles" ON public.admin_profiles AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_audit_logs" ON public.audit_logs AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_billing_notifications" ON public.billing_notifications AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "public_read_business_hours" ON public.business_hours AS PERMISSIVE FOR SELECT TO anon,authenticated USING (true);
CREATE POLICY "public_read_active_categories" ON public.categories AS PERMISSIVE FOR SELECT TO anon,authenticated USING (is_active);
CREATE POLICY "client_roles_denied_daily_closings" ON public.daily_closings AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_financial_transactions" ON public.financial_transactions AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_inventory_items" ON public.inventory_items AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_inventory_movements" ON public.inventory_movements AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_invoices" ON public.invoices AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_kitchen_notifications" ON public.kitchen_notifications AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_order_item_addons" ON public.order_item_addons AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_order_items" ON public.order_items AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_order_history" ON public.order_status_history AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "admin_realtime_select_orders" ON public.orders AS PERMISSIVE FOR SELECT TO authenticated USING (private.is_active_admin(ARRAY['owner'::text, 'manager'::text, 'attendant'::text, 'kitchen'::text]));
CREATE POLICY "client_roles_denied_orders" ON public.orders AS PERMISSIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_payment_events" ON public.payment_events AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_plans" ON public.plans AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "public_read_addon_group_items" ON public.product_addon_group_items AS PERMISSIVE FOR SELECT TO anon,authenticated USING ((EXISTS ( SELECT 1
   FROM ((product_addon_groups g
     JOIN products p ON ((p.id = g.product_id)))
     JOIN addons a ON ((a.id = product_addon_group_items.addon_id)))
  WHERE ((g.id = product_addon_group_items.group_id) AND g.is_active AND p.is_active AND a.is_active))));
CREATE POLICY "public_read_active_addon_groups" ON public.product_addon_groups AS PERMISSIVE FOR SELECT TO anon,authenticated USING ((is_active AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_addon_groups.product_id) AND p.is_active)))));
CREATE POLICY "client_roles_denied_product_recipes" ON public.product_recipes AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "public_read_active_variants" ON public.product_variants AS PERMISSIVE FOR SELECT TO anon,authenticated USING ((is_active AND (EXISTS ( SELECT 1
   FROM products p
  WHERE ((p.id = product_variants.product_id) AND p.is_active)))));
CREATE POLICY "public_read_active_products" ON public.products AS PERMISSIVE FOR SELECT TO anon,authenticated USING (is_active);
CREATE POLICY "client_roles_denied_private_settings" ON public.restaurant_private_settings AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "public_read_restaurant_settings" ON public.restaurant_public_settings AS PERMISSIVE FOR SELECT TO anon,authenticated USING (true);
CREATE POLICY "client_roles_denied_subscriptions" ON public.subscriptions AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "client_roles_denied_usage_metrics" ON public.usage_metrics AS PERMISSIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false);
CREATE POLICY "admin_realtime_select_whatsapp_conversations" ON public.whatsapp_conversations AS PERMISSIVE FOR SELECT TO authenticated USING (private.is_active_admin(ARRAY['owner'::text, 'manager'::text, 'attendant'::text]));
CREATE POLICY "client_roles_denied_whatsapp_conversations" ON public.whatsapp_conversations AS PERMISSIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY "admin_realtime_select_whatsapp_messages" ON public.whatsapp_messages AS PERMISSIVE FOR SELECT TO authenticated USING (private.is_active_admin(ARRAY['owner'::text, 'manager'::text, 'attendant'::text]));
CREATE POLICY "client_roles_denied_whatsapp_messages" ON public.whatsapp_messages AS PERMISSIVE FOR ALL TO anon USING (false) WITH CHECK (false);
CREATE POLICY "admin_product_images_delete" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'product-images'::text) AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text])));
CREATE POLICY "admin_product_images_insert" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'product-images'::text) AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text])));
CREATE POLICY "admin_product_images_select" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'product-images'::text) AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text])));
CREATE POLICY "admin_product_images_update" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'product-images'::text) AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text]))) WITH CHECK (((bucket_id = 'product-images'::text) AND private.is_active_admin(ARRAY['owner'::text, 'manager'::text])));
