// Source delivery and a new installation are a one-time product, independent
// of the hosted subscription catalogue, its billing cycles and usage quotas.
export const LIFETIME_SOURCE_PLAN = {
  id: 'lifetime-source',
  name: 'Vitalicio',
  price: 10_000_000,
  amountInCents: 1_000_000_000,
  currency: 'COP',
  benefits: [
    'Código fuente completo de MotoManager',
    'Montaje desde cero en tu instalación',
    'Todos los módulos del producto',
    'Uso vitalicio para tu operación',
  ],
} as const;

export const LIFETIME_SOURCE_PRICE = new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: LIFETIME_SOURCE_PLAN.currency, maximumFractionDigits: 0,
}).format(LIFETIME_SOURCE_PLAN.price);
