const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formata valores numéricos em Reais brasileiros (ex: "R$ 25,00").
 */
export function formatBRL(value: number): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  return brlFormatter.format(safeValue).replace(/\u00A0/g, ' ');
}

/**
 * Arredonda valores financeiros para 2 casas decimais evitando ruído de ponto flutuante.
 */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
