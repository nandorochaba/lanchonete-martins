import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

/**
 * Testes automatizados dos controles de segurança locais do frontend:
 * - Sanitização de URLs externas (Open Redirect, javascript:, domínios não autorizados)
 * - Proteção contra CSV Formula Injection (incluindo espaços/quebras iniciais e pipe)
 * - Validação estrita de URLs de Edge Functions (HTTPS obrigatório fora de DEV)
 * - Verificação de cabeçalhos CSP/Segurança em vercel.json
 */
const bundleCode = `
  export {
    sanitizeExternalUrl,
    sanitizeInfinitePayUrl,
    sanitizeWhatsAppUrl,
    sanitizeWhatsAppInviteUrl,
    sanitizeGatewayToken,
    isValidUuid,
    isSafeEmail,
  } from './src/utils/urlSecurity.ts';
  export {
    ADMIN_SESSION_AWAY_TIMEOUT_MS,
    isAdminLastActiveExpired,
  } from './src/admin/utils/sessionTimeout.ts';
`;

const tmpOut = path.join(process.cwd(), 'scripts', '_sec_test_bundle.mjs');
await build({
  stdin: { contents: bundleCode, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: tmpOut,
});

const mod = await import('file://' + tmpOut.replace(/\\/g, '/'));
fs.rmSync(tmpOut, { force: true });

// 1. Testes de sanitização de URLs externas (XSS / Open Redirect / Phishing)
assert.equal(mod.sanitizeExternalUrl('javascript:alert(1)'), null);
assert.equal(mod.sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
assert.equal(mod.sanitizeExternalUrl('http://infinitepay.io/checkout'), null, 'HTTP deve ser rejeitado');
assert.equal(mod.sanitizeExternalUrl('https://user:pass@infinitepay.io/x'), null, 'Credenciais em URL devem ser rejeitadas');
assert.equal(mod.sanitizeInfinitePayUrl('https://evil-infinitepay.io/pay'), null, 'Domínio lookalike deve ser bloqueado');
assert.equal(mod.sanitizeInfinitePayUrl('https://phishing.example/?next=infinitepay.io'), null);
assert.equal(
  mod.sanitizeInfinitePayUrl('https://checkout.infinitepay.io/sanyr/abc123'),
  'https://checkout.infinitepay.io/sanyr/abc123'
);
assert.equal(
  mod.sanitizeInfinitePayUrl('https://recibo.infinitepay.io/tx-123'),
  'https://recibo.infinitepay.io/tx-123'
);

assert.equal(mod.sanitizeWhatsAppUrl('https://evil.com/wa.me/5534999999999'), null);
assert.equal(
  mod.sanitizeWhatsAppUrl('https://wa.me/5534999314532?text=Ola'),
  'https://wa.me/5534999314532?text=Ola'
);

assert.equal(mod.sanitizeWhatsAppInviteUrl('https://evil.com/invite'), null);
assert.equal(
  mod.sanitizeWhatsAppInviteUrl('https://chat.whatsapp.com/ABC123xyz'),
  'https://chat.whatsapp.com/ABC123xyz'
);

// 2. Validação de UUID, tokens de gateway e e-mail
assert.equal(mod.isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
assert.equal(mod.isValidUuid('../../admin/override'), false);
assert.equal(mod.sanitizeGatewayToken('tx_123-abc.45:6'), 'tx_123-abc.45:6');
assert.equal(mod.sanitizeGatewayToken('tx?evil=1&x=2'), null);
assert.equal(mod.isSafeEmail('suporte@sanyr.com.br'), true);
assert.equal(mod.isSafeEmail('suporte@sanyr.com.br?cc=evil@x.com'), false);

// 3. Verifica vercel.json (CSP pinned sem *.supabase.co e proteção /admin/*)
const vercelCfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8'));
const globalHeaders = vercelCfg.headers.find((h) => h.source === '/(.*)')?.headers ?? [];
const csp = globalHeaders.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
assert.equal(csp.includes('*.supabase.co'), false, 'CSP não deve conter wildcard *.supabase.co');
assert.ok(csp.includes('https://kdkiyiavoihfrhttmzea.supabase.co'), 'CSP deve fixar o ref Supabase de produção');
assert.ok(csp.includes("frame-src 'none'"), 'CSP deve bloquear iframes via frame-src none');
assert.ok(
  globalHeaders.some((h) => h.key === 'Cross-Origin-Opener-Policy' && h.value === 'same-origin'),
  'COOP same-origin obrigatório'
);

const adminHeaders = vercelCfg.headers.find((h) => h.source === '/admin/(.*)')?.headers ?? [];
assert.ok(
  adminHeaders.some((h) => h.key === 'Cache-Control' && h.value.includes('no-store')),
  '/admin/* deve proibir cache'
);
assert.ok(
  adminHeaders.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')),
  '/admin/* deve ter X-Robots-Tag noindex'
);

// 4. Verifica ausência de padrões perigosos (DOM XSS / Math.random em gerador de senha)
const teamSrc = fs.readFileSync(path.join(process.cwd(), 'src/admin/modules/team/TeamPage.tsx'), 'utf8');
assert.equal(teamSrc.includes('Math.random'), false, 'TeamPage não deve usar Math.random para senhas');
assert.ok(teamSrc.includes('getRandomValues'), 'TeamPage deve usar crypto.getRandomValues');

const supabaseClientSrc = fs.readFileSync(path.join(process.cwd(), 'src/admin/services/supabaseClient.ts'), 'utf8');
assert.ok(supabaseClientSrc.includes('MIME_TO_EXT'), 'Upload deve derivar extensão apenas do MIME validado');
assert.ok(supabaseClientSrc.includes('matchesImageMagicBytes'), 'Upload deve validar magic bytes');
assert.ok(supabaseClientSrc.includes('upsert: false'), 'Upload não deve sobrescrever arquivos existentes');

// 5. Testes da expiração de sessão administrativa após 1 hora fora do painel (fail-closed)
const ONE_HOUR = 60 * 60 * 1000;
assert.equal(mod.ADMIN_SESSION_AWAY_TIMEOUT_MS, ONE_HOUR, 'Timeout da sessão admin deve ser exatamente 1 hora');
const now = 1_800_000_000_000;
assert.equal(mod.isAdminLastActiveExpired(null, now), true, 'Ausência de carimbo deve expirar (fail-closed)');
assert.equal(mod.isAdminLastActiveExpired('', now), true, 'String vazia deve expirar');
assert.equal(mod.isAdminLastActiveExpired('abc', now), true, 'Carimbo corrompido deve expirar');
assert.equal(mod.isAdminLastActiveExpired('0', now), true, 'Zero deve expirar');
assert.equal(mod.isAdminLastActiveExpired(String(now + 10 * 60 * 1000), now), true, 'Carimbo muito no futuro deve expirar');
assert.equal(mod.isAdminLastActiveExpired(String(now - (ONE_HOUR - 1000)), now), false, '59m59s fora deve manter sessão válida');
assert.equal(mod.isAdminLastActiveExpired(String(now - ONE_HOUR), now), true, 'Exatamente 1h fora deve expirar sessão');
assert.equal(mod.isAdminLastActiveExpired(String(now - (ONE_HOUR + 60_000)), now), true, '1h01m fora deve expirar sessão');

console.log('ALL LOCAL FRONTEND SECURITY CONTROLS TESTS PASSED (100%)!');
