-- ============================================================================
-- Autenticação do Painel Administrativo via Código OTP no WhatsApp
-- Migration: add_admin_whatsapp_otp
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;

CREATE TABLE IF NOT EXISTS private.admin_whatsapp_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_profile_id uuid NOT NULL REFERENCES public.admin_profiles(id) ON DELETE CASCADE,
  phone_normalized text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NULL,
  request_ip text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_whatsapp_otps_profile_created_idx
  ON private.admin_whatsapp_otps (admin_profile_id, created_at DESC);

CREATE INDEX IF NOT EXISTS admin_whatsapp_otps_expires_idx
  ON private.admin_whatsapp_otps (expires_at);

ALTER TABLE private.admin_whatsapp_otps ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.admin_whatsapp_otps FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_admin_whatsapp_otp(
  p_admin_profile_id uuid,
  p_phone_normalized text,
  p_code_hash text,
  p_ttl_seconds integer DEFAULT 300,
  p_request_ip text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_ttl integer := LEAST(GREATEST(COALESCE(p_ttl_seconds, 300), 60), 600);
  v_expires timestamptz := v_now + make_interval(secs => v_ttl);
  v_id uuid;
BEGIN
  IF p_admin_profile_id IS NULL OR length(trim(COALESCE(p_code_hash, ''))) < 32 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  UPDATE private.admin_whatsapp_otps
  SET consumed_at = v_now
  WHERE admin_profile_id = p_admin_profile_id
    AND consumed_at IS NULL;

  INSERT INTO private.admin_whatsapp_otps (
    admin_profile_id,
    phone_normalized,
    code_hash,
    attempts,
    max_attempts,
    expires_at,
    request_ip
  )
  VALUES (
    p_admin_profile_id,
    COALESCE(p_phone_normalized, ''),
    p_code_hash,
    0,
    5,
    v_expires,
    p_request_ip
  )
  RETURNING id INTO v_id;

  IF random() < 0.2 THEN
    DELETE FROM private.admin_whatsapp_otps
    WHERE expires_at < v_now - interval '24 hours';
  END IF;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'expires_at', v_expires);
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_admin_whatsapp_otp(
  p_admin_profile_id uuid,
  p_code_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_row private.admin_whatsapp_otps%ROWTYPE;
  v_next_attempts integer;
BEGIN
  IF p_admin_profile_id IS NULL OR length(trim(COALESCE(p_code_hash, ''))) < 32 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  SELECT *
  INTO v_row
  FROM private.admin_whatsapp_otps
  WHERE admin_profile_id = p_admin_profile_id
    AND consumed_at IS NULL
    AND expires_at > v_now
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'expired_or_missing');
  END IF;

  IF v_row.attempts >= v_row.max_attempts THEN
    UPDATE private.admin_whatsapp_otps
    SET consumed_at = v_now
    WHERE id = v_row.id;
    RETURN jsonb_build_object('ok', false, 'reason', 'too_many_attempts', 'remaining_attempts', 0);
  END IF;

  IF v_row.code_hash = p_code_hash THEN
    UPDATE private.admin_whatsapp_otps
    SET consumed_at = v_now
    WHERE id = v_row.id;
    RETURN jsonb_build_object('ok', true, 'otp_id', v_row.id);
  END IF;

  v_next_attempts := v_row.attempts + 1;

  UPDATE private.admin_whatsapp_otps
  SET attempts = v_next_attempts,
      consumed_at = CASE WHEN v_next_attempts >= v_row.max_attempts THEN v_now ELSE NULL END
  WHERE id = v_row.id;

  IF v_next_attempts >= v_row.max_attempts THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'too_many_attempts', 'remaining_attempts', 0);
  END IF;

  RETURN jsonb_build_object(
    'ok', false,
    'reason', 'invalid_code',
    'remaining_attempts', GREATEST(0, v_row.max_attempts - v_next_attempts)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_admin_whatsapp_otp(uuid, text, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_admin_whatsapp_otp(uuid, text, text, integer, text) TO service_role;

REVOKE ALL ON FUNCTION public.verify_admin_whatsapp_otp(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_admin_whatsapp_otp(uuid, text) TO service_role;
