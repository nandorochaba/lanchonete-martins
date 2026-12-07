import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

/**
 * Testa a camada de mapeamento, regras de negócio, payload POST /orders e
 * integridade real do catálogo retornado pela API `martins-api` no Supabase.
 */
const API_BASE =
  process.env.VITE_API_BASE_URL ||
  'https://kdkiyiavoihfrhttmzea.supabase.co/functions/v1/martins-api';

const bundleCode = `
  export { mapApiCatalogResponse } from './src/services/catalogMapper.ts';
  export {
    getAvailableOptions,
    getAvailableAddonGroups,
    getProductStartingPrice,
    calculateUnitPrice,
    calculateCartTotals,
    validateAddonGroupSelections,
  } from './src/utils/pricing.ts';
  export {
    buildCreateOrderPayload,
    buildWhatsAppSupportUrl,
    generateIdempotencyKey,
  } from './src/utils/whatsapp.ts';
  export { filterProducts, formatPhoneInput } from './src/utils/search.ts';
`;

const tmpOut = path.join(process.cwd(), 'scripts', '_test_bundle.mjs');
await build({
  stdin: { contents: bundleCode, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: tmpOut,
});

const mod = await import('file://' + tmpOut.replace(/\\/g, '/'));
fs.rmSync(tmpOut, { force: true });

// 1. Verifica /health real
const healthRes = await fetch(`${API_BASE}/health`);
assert.equal(healthRes.status, 200, 'GET /health deve retornar 200');
const healthJson = await healthRes.json();
assert.equal(healthJson.ok, true);
console.log('OK: GET /health ->', JSON.stringify(healthJson));

// 2. Verifica /catalog real e mapeamento completo
const catalogRes = await fetch(`${API_BASE}/catalog`);
assert.equal(catalogRes.status, 200, 'GET /catalog deve retornar 200');
const rawCatalog = await catalogRes.json();
const snapshot = mod.mapApiCatalogResponse(rawCatalog);

assert.equal(snapshot.categories.length, 9, 'Devem existir 9 categorias reais no Supabase');
assert.equal(snapshot.products.length, 77, 'Devem existir 77 produtos reais no Supabase');
assert.equal(snapshot.settings.name, 'Lanchonete Martins');
assert.equal(snapshot.settings.slogan, 'Sabor e qualidade em um só lugar!');
assert.ok(
  snapshot.settings.whatsappNumber?.startsWith('5534'),
  `WhatsApp da loja deve ser DDD 34, recebido: ${snapshot.settings.whatsappNumber}`
);
assert.deepEqual(
  snapshot.settings.paymentMethods.map((m) => m.id),
  ['pix', 'cash'],
  'Pagamentos da API devem ser Pix e Dinheiro'
);

// 2b. Verifica novas categorias Salgados (9 itens + 4 subcategorias) e Tapiocas Salgadas (16 itens)
const salgadosCat = snapshot.categories.find((c) => c.slug === 'salgados');
assert.ok(salgadosCat, 'Categoria Salgados deve existir');
const salgadosProds = snapshot.products.filter((p) => p.categoryId === salgadosCat.id);
assert.equal(salgadosProds.length, 9, 'Salgados deve possuir 9 produtos');
assert.deepEqual(
  Array.from(new Set(salgadosProds.map((p) => p.subcategory))),
  ['Pastéis Fritos na Hora', 'Coxinhas', 'Enroladinho', 'Espetinho'],
  'Subcategorias de Salgados devem estar mapeadas corretamente'
);

const tapiocasSalgadasCat = snapshot.categories.find((c) => c.slug === 'tapiocas-salgadas');
assert.ok(tapiocasSalgadasCat, 'Categoria Tapiocas Salgadas deve existir');
const tapiocasSalgadasProds = snapshot.products.filter((p) => p.categoryId === tapiocasSalgadasCat.id);
assert.equal(tapiocasSalgadasProds.length, 16, 'Tapiocas Salgadas deve possuir 16 produtos');

// 3. Verifica Monte seu Açaí (4 tamanhos + 3 grupos sem limite totalizando 13 adicionais)
const acaiCat = snapshot.categories.find((c) => c.slug === 'acai');
assert.equal(acaiCat?.name, 'Monte seu Açaí');
const acai = snapshot.products.find((p) => p.slug === 'acai');
assert.ok(acai, 'Produto Monte seu Açaí deve existir');
assert.equal(acai.name, 'Monte seu Açaí');
assert.equal(acai.requiresOptionSelection, true);
const options = mod.getAvailableOptions(acai);
assert.equal(options.length, 4, 'Monte seu Açaí deve possuir 4 tamanhos');
const groups = mod.getAvailableAddonGroups(acai);
assert.equal(groups.length, 3, 'Monte seu Açaí deve possuir 3 grupos de adicionais');
const allAcaiAddons = groups.flatMap((g) => g.addons);
assert.equal(allAcaiAddons.length, 13, 'Monte seu Açaí deve possuir 13 adicionais disponíveis');
for (const g of groups) {
  assert.equal(g.maxSelection, null, `Grupo "${g.name}" não deve ter limite de seleção`);
}

// 4. Verifica cálculo visual de carrinho com 5+ adicionais sem restrição (Entrega vs Retirada)
const opt400 = options.find((o) => o.label.includes('400'));
const nutella = allAcaiAddons.find((a) => a.name === 'Creme de Nutella');
const morango = allAcaiAddons.find((a) => a.name === 'Morango');
const pacoca = allAcaiAddons.find((a) => a.name.startsWith('Paçoca'));
const mm = allAcaiAddons.find((a) => a.name === 'M&M');
const leiteNinhoPo = allAcaiAddons.find((a) => a.name === 'Leite Ninho em pó');
const martinsClassico = snapshot.products.find((p) => p.slug === 'martins-classico');
assert.ok(opt400 && nutella && morango && pacoca && mm && leiteNinhoPo && martinsClassico);

// 400ml (12) + Creme de Nutella (5) + Morango (5) + 2x Paçoca (4) + M&M (2.5) + Leite Ninho em pó (3) = 31.50
const acaiUnit = mod.calculateUnitPrice(acai, opt400, [
  { ...nutella, quantity: 1 },
  { ...morango, quantity: 1 },
  { ...pacoca, quantity: 2 },
  { ...mm, quantity: 1 },
  { ...leiteNinhoPo, quantity: 1 },
]);
assert.equal(acaiUnit, 31.5);

const cartItems = [
  {
    cartItemId: 'item-1',
    productId: martinsClassico.id,
    productName: martinsClassico.name,
    productSlug: martinsClassico.slug,
    productImage: martinsClassico.image,
    categoryName: 'Hambúrgueres artesanais',
    basePrice: martinsClassico.price,
    selectedOption: null,
    selectedAddons: [],
    notes: 'Sem cebola',
    quantity: 2,
    unitPrice: 25,
    subtotal: 50,
  },
  {
    cartItemId: 'item-2',
    productId: acai.id,
    productName: acai.name,
    productSlug: acai.slug,
    productImage: acai.image,
    categoryName: 'Monte seu Açaí',
    basePrice: opt400.price,
    selectedOption: opt400,
    selectedAddons: [
      { ...nutella, quantity: 1 },
      { ...morango, quantity: 1 },
      { ...pacoca, quantity: 2 },
      { ...mm, quantity: 1 },
      { ...leiteNinhoPo, quantity: 1 },
    ],
    notes: 'Sem granola',
    quantity: 1,
    unitPrice: 31.5,
    subtotal: 31.5,
  },
];

const totals = mod.calculateCartTotals(cartItems, 'delivery', snapshot.settings);
assert.equal(totals.itemsCount, 3);
assert.equal(totals.subtotal, 81.5);
assert.equal(totals.deliveryFee, snapshot.settings.deliveryFee);
assert.equal(totals.total, 81.5 + snapshot.settings.deliveryFee);

// 5. Verifica estrutura do payload enviado para POST /orders (ZERO preços enviados!)
const payload = mod.buildCreateOrderPayload({
  customer: { fullName: 'Cliente Teste', phone: '(34) 99999-9999' },
  fulfillmentMode: 'delivery',
  address: {
    cep: '',
    street: 'Rua Exemplo',
    number: '100',
    neighborhood: 'Centro',
    complement: 'Casa',
    reference: 'Perto da praça',
  },
  paymentMethod: 'pix',
  customerNotes: 'Interfone 2',
  idempotencyKey: mod.generateIdempotencyKey(),
  items: cartItems,
});

assert.equal(payload.customer_phone, '34999999999');
assert.equal(payload.delivery_type, 'delivery');
assert.equal(payload.delivery_address, 'Rua Exemplo, 100');
assert.equal(payload.payment_method, 'pix');
assert.equal(payload.customer_notes, 'Interfone 2');
assert.equal(payload.items[0].product_id, martinsClassico.id);
assert.equal('variant_id' in payload.items[0], false, 'Produto sem variação não envia variant_id');
assert.equal(payload.items[1].product_id, acai.id);
assert.equal(payload.items[1].variant_id, opt400.id, 'Produto com variação envia variant_id UUID');
assert.equal(payload.items[1].addons.length, 5);
assert.equal('price' in payload.items[0], false, 'Frontend NÃO deve enviar preços como fonte de verdade');
assert.equal('total' in payload, false, 'Frontend NÃO deve enviar total ao backend');

// 6. Verifica que todas as imagens de fallback mapeadas existem em public/
for (const prod of snapshot.products) {
  if (!prod.imageFromBackend) {
    const localPath = path.join(process.cwd(), 'public', prod.image.replace(/^\//, ''));
    assert.ok(fs.existsSync(localPath), `Fallback ausente para ${prod.slug}: ${prod.image}`);
  }
}

// 7. Verifica resposta real de POST /orders quando loja está fechada (is_open === false)
if (!snapshot.settings.isOpen) {
  const closedRes = await fetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const closedBody = await closedRes.json();
  assert.equal(closedRes.status, 409, 'Loja fechada deve responder HTTP 409');
  assert.ok(typeof closedBody.error === 'string' && closedBody.error.length > 0);
  console.log('OK: POST /orders with is_open=false -> HTTP 409:', closedBody.error);
}

console.log('ALL REAL SUPABASE API INTEGRATION & BUSINESS RULES TESTS PASSED (100%)!');
