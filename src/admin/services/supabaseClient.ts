import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const SUPABASE_ANON_KEY = (
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  ''
).trim();

/**
 * Bucket oficial auditado no projeto Supabase `lanchonete-martins`.
 * Configuração verificada: public=true, limite 8 MB, MIME image/jpeg|png|webp|avif.
 */
export const PRODUCT_IMAGES_BUCKET = 'product-images';
export const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

let clientInstance: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getSupabaseConfigSummary(): {
  urlConfigured: boolean;
  anonKeyConfigured: boolean;
  urlPreview: string;
} {
  return {
    urlConfigured: Boolean(SUPABASE_URL),
    anonKeyConfigured: Boolean(SUPABASE_ANON_KEY),
    urlPreview: SUPABASE_URL || 'Não configurado (VITE_SUPABASE_URL)',
  };
}

/**
 * Cliente Supabase para uso exclusivo com chave pública (anon/publishable) + sessão autenticada.
 * NUNCA utilize service_role no frontend.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!clientInstance) {
    clientInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return clientInstance;
}

export function validateProductImageFile(file: File): string | null {
  if (
    !ALLOWED_IMAGE_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
    )
  ) {
    return 'Formato inválido. Envie uma imagem JPG, PNG, WebP ou AVIF.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'A imagem é muito grande. Envie uma foto de até 8 MB.';
  }
  return null;
}

export async function uploadProductImageToStorage(
  file: File,
  folder: 'products' | 'categories' | 'brand' = 'products'
): Promise<{ path: string; publicUrl: string }> {
  const validationError = validateProductImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Serviço de envio de imagens temporariamente indisponível.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'webp';
  const safeBase = file.name
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  const objectPath = `${folder}/${safeBase || 'item'}-${Date.now()}.${ext}`;

  const { error } = await client.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .upload(objectPath, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type,
    });

  if (error) {
    throw new Error(
      'Não foi possível salvar a foto agora. Tente novamente em instantes ou use uma imagem menor.'
    );
  }

  const { data } = client.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(objectPath);
  return { path: objectPath, publicUrl: data.publicUrl };
}

export async function removeProductImageFromStorage(path: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !path) return;
  const { error } = await client.storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
  if (error) {
    throw new Error('Não foi possível remover a imagem no momento.');
  }
}
