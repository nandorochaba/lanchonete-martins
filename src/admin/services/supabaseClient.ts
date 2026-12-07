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

type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

const MIME_TO_EXT: Record<AllowedImageMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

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
      file.type as AllowedImageMime
    )
  ) {
    return 'Formato inválido. Envie uma imagem JPG, PNG, WebP ou AVIF.';
  }
  if (file.size <= 0) {
    return 'O arquivo selecionado está vazio. Escolha uma imagem válida.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'A imagem é muito grande. Envie uma foto de até 8 MB.';
  }
  return null;
}

function matchesImageMagicBytes(bytes: Uint8Array, mime: AllowedImageMime): boolean {
  if (bytes.length < 12) return false;
  if (mime === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (mime === 'image/avif') {
    // ISO BMFF box header: bytes 4..7 == "ftyp"
    return bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
  }
  return false;
}

export async function validateProductImageContent(file: File): Promise<string | null> {
  const basicError = validateProductImageFile(file);
  if (basicError) return basicError;

  try {
    const headerBuf = await file.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);
    if (!matchesImageMagicBytes(bytes, file.type as AllowedImageMime)) {
      return 'O conteúdo do arquivo não corresponde a uma imagem JPG, PNG, WebP ou AVIF válida.';
    }
  } catch {
    return 'Não foi possível validar o arquivo de imagem selecionado.';
  }

  return null;
}

function generateShortRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 12);
  }
  return String(Date.now());
}

export async function uploadProductImageToStorage(
  file: File,
  folder: 'products' | 'categories' | 'brand' = 'products'
): Promise<{ path: string; publicUrl: string }> {
  const validationError = await validateProductImageContent(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Serviço de envio de imagens temporariamente indisponível.');
  }

  // Extensão derivada EXCLUSIVAMENTE do MIME validado (nunca de file.name)
  const ext = MIME_TO_EXT[file.type as AllowedImageMime];
  const safeBase = file.name
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

  const objectPath = `${folder}/${safeBase || 'item'}-${Date.now()}-${generateShortRandomId()}.${ext}`;

  const { error } = await client.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .upload(objectPath, file, {
      cacheControl: '3600',
      upsert: false,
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
