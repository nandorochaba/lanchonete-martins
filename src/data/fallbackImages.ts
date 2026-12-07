/**
 * Mapa exclusivo de imagens locais de fallback visual (usadas APENAS quando
 * `image_url` retornado pelo Supabase Storage estiver nulo).
 *
 * Não contém preços, descrições, categorias ou regras comerciais — toda a fonte
 * de verdade do catálogo vem diretamente da Edge Function `martins-api`.
 */

export const BRAND_FALLBACK_IMAGES = {
  logo: '/images/brand/logo-martins.png',
  heroCover: '/images/brand/hero-burger.webp',
  defaultProduct: '/images/products/hamburguer-martins-classico.webp',
} as const;

export const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
  'sanduiches-pao-de-sal': '/images/products/sanduiche-pernil-mineiro.webp',
  acai: '/images/products/acai-tradicional.webp',
  'cuscuz-recheado': '/images/products/cuscuz-do-ge.webp',
  'caldos-vitaminas-sucos': '/images/categories/cat-vitaminas-sucos.webp',
  'hamburgueres-artesanais': '/images/products/hamburguer-bacon-supreme.webp',
  'tapiocas-doces': '/images/products/tapioca-morango-dos-sonhos.webp',
  'tapiocas-salgadas': '/images/categories/cat-tapiocas-salgadas.webp',
  salgados: '/images/categories/cat-salgados.webp',
  'porcoes-picadinhos': '/images/products/porcao-batata-especial-martins.webp',
};

export const PRODUCT_FALLBACK_IMAGES: Record<string, string> = {
  // Sanduíches no pão de sal
  'pernil-mineiro': '/images/products/sanduiche-pernil-mineiro.webp',
  'bacon-supreme-sanduiche': '/images/products/sanduiche-bacon-supreme.webp',
  'martins-bruto': '/images/products/sanduiche-martins-bruto.webp',
  'bife-campeiro': '/images/products/sanduiche-bife-campeiro.webp',
  'frango-cremoso': '/images/products/sanduiche-frango-cremoso.webp',
  sertanejo: '/images/products/sanduiche-sertanejo.webp',
  'classico-martins-sanduiche': '/images/products/sanduiche-classico-martins.webp',
  'completo-especial': '/images/products/sanduiche-completo-especial.webp',

  // Açaí
  acai: '/images/products/acai-tradicional.webp',

  // Cuscuz recheado
  xiquezinho: '/images/products/cuscuz-xiquezinho.webp',
  arretado: '/images/products/cuscuz-arretado.webp',
  oxente: '/images/products/cuscuz-oxente.webp',
  'pe-de-serra': '/images/products/cuscuz-pe-de-serra.webp',
  'cuscuz-do-ge': '/images/products/cuscuz-do-ge.webp',

  // Caldos, vitaminas e sucos
  'caldo-mocoto': '/images/products/caldo-mocoto.webp',
  'caldo-feijao': '/images/products/caldo-feijao.webp',
  'caldo-frango': '/images/products/caldo-frango.webp',
  'vitamina-banana': '/images/products/vitamina-banana.webp',
  'vitamina-maracuja': '/images/products/vitamina-maracuja.webp',
  'vitamina-morango': '/images/products/vitamina-morango.webp',
  'suco-goiaba': '/images/products/suco-goiaba.webp',
  'suco-acerola': '/images/products/suco-acerola.webp',
  'suco-abacaxi': '/images/products/suco-abacaxi.webp',
  'suco-maracuja': '/images/products/suco-maracuja.webp',

  // Hambúrgueres artesanais
  'martins-classico': '/images/products/hamburguer-martins-classico.webp',
  'bacon-supreme-burger': '/images/products/hamburguer-bacon-supreme.webp',
  duplo: '/images/products/hamburguer-duplo.webp',
  'smash-burguer': '/images/products/hamburguer-smash-burguer.webp',
  tudao: '/images/products/hamburguer-tudao.webp',

  // Tapiocas doces
  'tentacao-do-martins': '/images/products/tapioca-tentacao-do-martins.webp',
  'doce-paixao': '/images/products/tapioca-doce-paixao.webp',
  mineirinha: '/images/products/tapioca-mineirinha.webp',
  'beijo-de-coco': '/images/products/tapioca-beijo-de-coco.webp',
  'romeu-julieta': '/images/products/tapioca-romeu-e-julieta.webp',
  'goiabada-tropical': '/images/products/tapioca-goiabada-tropical.webp',
  'doce-de-goiaba': '/images/products/tapioca-doce-de-goiaba.webp',
  'banana-caramelada': '/images/products/tapioca-banana-caramelada.webp',
  'banana-nevada': '/images/products/tapioca-banana-nevada.webp',
  'banana-mineira': '/images/products/tapioca-banana-mineira.webp',
  'morango-dos-sonhos': '/images/products/tapioca-morango-dos-sonhos.webp',
  'morango-mineiro': '/images/products/tapioca-morango-mineiro.webp',
  'morango-encantado': '/images/products/tapioca-morango-encantado.webp',
  'choco-martins': '/images/products/tapioca-choco-martins.webp',
  'nuvem-doce': '/images/products/tapioca-nuvem-doce.webp',

  // Tapiocas salgadas
  'tapioca-salgada-queijuda': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-tres-queijos': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-calabresa-cremosa': '/images/products/tapioca-salgada-carne.webp',
  'tapioca-salgada-calabresa-mineira': '/images/products/tapioca-salgada-carne.webp',
  'tapioca-salgada-frango-cremoso': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-frango-com-queijo': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-mista': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-sertaneja': '/images/products/tapioca-salgada-carne.webp',
  'tapioca-salgada-carne-de-sol': '/images/products/tapioca-salgada-carne.webp',
  'tapioca-salgada-calabresuda': '/images/products/tapioca-salgada-carne.webp',
  'tapioca-salgada-presuntinho': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-caipirinha': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-ovo-com-queijo': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-omelete': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-manteiguinha': '/images/products/tapioca-salgada-queijo.webp',
  'tapioca-salgada-martins-especial': '/images/products/tapioca-salgada-carne.webp',

  // Salgados
  'pastel-carne-moida': '/images/products/salgado-pastel.webp',
  'pastel-queijo': '/images/products/salgado-pastel.webp',
  'pastel-presunto-queijo': '/images/products/salgado-pastel.webp',
  pastelao: '/images/products/salgado-pastel.webp',
  'coxinha-frango-catupiry': '/images/products/salgado-coxinha.webp',
  'coxinha-costela-desfiada': '/images/products/salgado-coxinha.webp',
  'coxinha-frango-desfiado': '/images/products/salgado-coxinha.webp',
  'enroladinho-salsicha': '/images/products/salgado-enroladinho.webp',
  'espetinho-frango': '/images/products/salgado-espetinho.webp',

  // Porções e picadinhos
  'coracao-do-martins': '/images/products/porcao-coracao-do-martins.webp',
  'franguinho-crocante': '/images/products/porcao-franguinho-crocante.webp',
  'picadinho-boiadeiro': '/images/products/porcao-picadinho-boiadeiro.webp',
  'picadinho-caipira': '/images/products/porcao-picadinho-caipira.webp',
  'porquinho-dourado': '/images/products/porcao-porquinho-dourado.webp',
  'torresmo-crocante': '/images/products/porcao-torresmo-crocante.webp',
  'batata-tradicional': '/images/products/porcao-batata-tradicional.webp',
  'batata-especial-martins': '/images/products/porcao-batata-especial-martins.webp',
};

/**
 * Slugs priorizados na vitrine "Destaques da Martins" quando presentes no catálogo da API.
 */
export const FEATURED_SLUGS_ORDER = [
  'martins-classico',
  'bacon-supreme-burger',
  'acai',
  'tentacao-do-martins',
  'cuscuz-do-ge',
  'batata-especial-martins',
] as const;

export function resolveCategoryFallbackImage(categorySlug: string): string {
  return CATEGORY_FALLBACK_IMAGES[categorySlug] ?? BRAND_FALLBACK_IMAGES.defaultProduct;
}

export function resolveProductFallbackImage(productSlug: string, categorySlug?: string): string {
  return (
    PRODUCT_FALLBACK_IMAGES[productSlug] ??
    (categorySlug ? CATEGORY_FALLBACK_IMAGES[categorySlug] : undefined) ??
    BRAND_FALLBACK_IMAGES.defaultProduct
  );
}
