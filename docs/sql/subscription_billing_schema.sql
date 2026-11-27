-- ============================================================================
-- SANYR TECNOLOGIA — Schema SaaS Multi-Tenant de Assinaturas e Cobrança
-- Preparado para PostgreSQL / Supabase (RLS estrita + Idempotência de Webhook)
-- ============================================================================
-- NOTA: Este script é a especificação pronta para revisão e aplicação quando
-- o gateway de pagamentos recorrente for escolhido e conectado pela Sanyr.
-- NÃO executa inserções fictícias em produção.

CREATE TABLE IF NOT EXISTS public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  price numeric(10, 2) NOT NULL CHECK (price >= 0),
  billing_cycle text NOT NULL DEFAULT 'monthly'
    CHECK (billing_cycle IN ('monthly', 'semiannual', 'annual')),
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL UNIQUE,
  tenant_name text NOT NULL,
  plan_id uuid NOT NULL REFERENCES public.plans(id),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN (
      'active',
      'awaiting_payment',
      'payment_pending',
      'grace_period',
      'suspended',
      'canceled',
      'expired'
    )),
  started_at timestamptz NOT NULL DEFAULT now(),
  current_period_start timestamptz NOT NULL,
  current_period_end timestamptz NOT NULL,
  next_billing_at timestamptz,
  due_date timestamptz,
  grace_period_days integer NOT NULL DEFAULT 10 CHECK (grace_period_days >= 0),
  payment_method_type text NOT NULL DEFAULT 'pix'
    CHECK (payment_method_type IN ('pix', 'credit_card', 'boleto', 'undefined')),
  payment_method_label text NOT NULL DEFAULT 'Pix',
  payment_method_details text,
  gateway_provider text,
  gateway_customer_id text,
  gateway_subscription_id text,
  billing_portal_url text,
  canceled_at timestamptz,
  suspended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  tenant_id text NOT NULL,
  reference_code text NOT NULL UNIQUE,
  amount numeric(10, 2) NOT NULL CHECK (amount >= 0),
  due_date timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'paid',
      'pending',
      'overdue',
      'failed',
      'expired',
      'refunded',
      'chargeback',
      'canceled'
    )),
  payment_method text NOT NULL DEFAULT 'pix',
  paid_at timestamptz,
  gateway_reference text,
  checkout_url text,
  receipt_url text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotência obrigatória para webhooks de pagamento: (provider, event_id) único
CREATE TABLE IF NOT EXISTS public.payment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  payload_reference jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (provider, event_id)
);

CREATE TABLE IF NOT EXISTS public.usage_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  resource_type text NOT NULL,
  label text NOT NULL,
  unit text NOT NULL DEFAULT 'count' CHECK (unit IN ('bytes', 'count')),
  current_usage bigint NOT NULL DEFAULT 0 CHECK (current_usage >= 0),
  usage_limit bigint NOT NULL CHECK (usage_limit > 0),
  enforces_hard_block boolean NOT NULL DEFAULT false,
  measured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, resource_type)
);

CREATE TABLE IF NOT EXISTS public.billing_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  notification_type text NOT NULL, -- pre_due_3d, due_today, overdue_1d, overdue_5d, overdue_9d, suspended
  channel text NOT NULL DEFAULT 'panel',
  sent_at timestamptz NOT NULL DEFAULT now(),
  delivery_status text NOT NULL DEFAULT 'sent'
);

-- Índices de performance e isolamento por tenant
CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant ON public.subscriptions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_invoices_subscription_due ON public.invoices(subscription_id, due_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_tenant_status ON public.invoices(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_usage_metrics_tenant ON public.usage_metrics(tenant_id);
CREATE INDEX IF NOT EXISTS idx_billing_notifications_sub ON public.billing_notifications(subscription_id, sent_at DESC);

-- RLS estrita: acesso direto bloqueado para anon/authenticated;
-- todas as operações passam por Edge Functions autenticadas (JWT + tenant_id + RBAC).
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY client_roles_denied_plans ON public.plans FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY client_roles_denied_subscriptions ON public.subscriptions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY client_roles_denied_invoices ON public.invoices FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY client_roles_denied_payment_events ON public.payment_events FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY client_roles_denied_usage_metrics ON public.usage_metrics FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY client_roles_denied_billing_notifications ON public.billing_notifications FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
