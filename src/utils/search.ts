import type { Category, Product } from '../types';

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterProducts(
  products: Product[],
  categories: Category[],
  query: string,
  categoryId?: string | null
): Product[] {
  const normalizedQuery = normalizeText(query);
  const categoryNameById = new Map(
    categories.map((cat) => [cat.id, normalizeText(`${cat.name} ${cat.fullName}`)])
  );

  return products.filter((product) => {
    if (categoryId && product.categoryId !== categoryId) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    const addonNames = product.addonGroups
      .flatMap((group) => group.addons.map((addon) => addon.name))
      .join(' ');
    const variantNames = product.options.map((opt) => opt.label).join(' ');

    const haystack = normalizeText(
      [
        product.name,
        product.description,
        product.subcategory ?? '',
        variantNames,
        addonNames,
        categoryNameById.get(product.categoryId) ?? '',
      ].join(' ')
    );

    return tokens.every((token) => haystack.includes(token));
  });
}

export function formatPhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  // Remove DDI +55 quando preenchido automaticamente pelo celular/navegador
  if (digits.startsWith('55') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  digits = digits.slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatCepInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}
