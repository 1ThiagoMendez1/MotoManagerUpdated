import 'server-only';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { LIFETIME_SOURCE_PLAN } from '@/lib/constants/lifetime-source-plan';
import { subscriptionCheckoutReady, wompiConfig } from './wompi-config';
import { wompiIntegrity, type WompiTransaction } from './wompi-protocol';
import { lifetimeReferencePattern, type LifetimeBuyer, type LifetimeReceipt } from './lifetime-shared';

export type LifetimeOrder = {
  reference: string; status: LifetimeReceipt['status']; amount_in_cents: number | string; currency: string;
  customer_email: string; customer_name: string; transaction_id: string | null;
};
export const newLifetimeBrowser = () => randomBytes(32).toString('base64url');
export const lifetimeBrowserHash = (token: string) => createHash('sha256').update('lifetime-browser:' + token).digest('hex');
export function lifetimeCheckoutReady() {
  const c = wompiConfig();
  return subscriptionCheckoutReady() && c.eventsSecret.startsWith(c.production ? 'prod_events_' : 'test_events_');
}
export function lifetimeOrigin() {
  const url = new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://motomanager.com.co');
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('La compra no está disponible temporalmente.');
  return url.origin;
}
export async function lifetimeRpc<T = any>(action: string, data: object = {}): Promise<T> {
  const { data: result, error } = await createAdminClient().rpc('lifetime_source_checkout', { p_action: action, p_data: data });
  if (error) throw new Error('No pudimos consultar o registrar esta compra. Conserva tu comprobante y vuelve a verificar.');
  return result as T;
}
export function lifetimeReceipt(order: LifetimeOrder): LifetimeReceipt {
  return { reference: order.reference, status: order.status, amount: Number(order.amount_in_cents) / 100,
    currency: order.currency, transactionId: order.transaction_id,
    fulfillment: order.status === 'APPROVED' ? 'awaiting_setup' : 'awaiting_payment' };
}
export function checkoutForLifetimeOrder(order: LifetimeOrder) {
  const config = wompiConfig();
  if (!lifetimeCheckoutReady() || order.status !== 'CREATED' || !lifetimeReferencePattern.test(order.reference) ||
    Number(order.amount_in_cents) !== LIFETIME_SOURCE_PLAN.amountInCents || order.currency !== 'COP') throw new Error('Esta compra no admite un nuevo pago.');
  return { publicKey: config.publicKey, reference: order.reference, amountInCents: Number(order.amount_in_cents), currency: order.currency,
    signature: wompiIntegrity(order.reference, Number(order.amount_in_cents), config.integritySecret),
    customerEmail: order.customer_email, customerName: order.customer_name,
    redirectUrl: lifetimeOrigin() + '/compra-vitalicio?reference=' + order.reference };
}
export async function createLifetimeCheckout(buyer: LifetimeBuyer, browser: string, ip: string) {
  if (!lifetimeCheckoutReady()) throw new Error('El pago en línea no está disponible temporalmente. Intenta de nuevo en unos minutos.');
  const config = wompiConfig();
  const order = await lifetimeRpc<LifetimeOrder & { error?: string }>('create', { ...buyer,
    reference: 'MM-LIFE-' + randomBytes(16).toString('hex'), browserHash: lifetimeBrowserHash(browser),
    requestHash: createHmac('sha256', config.integritySecret).update('lifetime-request:' + ip).digest('hex') });
  if (order.error === 'limited') return { limited: true as const };
  if (!lifetimeReferencePattern.test(order.reference) || ![LIFETIME_SOURCE_PLAN.amountInCents, 2_500_000_000].includes(Number(order.amount_in_cents)) || order.currency !== 'COP')
    throw new Error('No pudimos confirmar el valor de esta compra. Intenta nuevamente.');
  const receipt = lifetimeReceipt(order);
  if (['APPROVED', 'PENDING'].includes(order.status)) return { receipt };
  return { receipt, checkout: checkoutForLifetimeOrder(order) };
}
// Only call with a transaction independently fetched from Wompi's server API.
export async function applyLifetimeTransaction(transaction: WompiTransaction) {
  if (!lifetimeReferencePattern.test(transaction.reference || '')) throw new Error('La transacción no corresponde a una compra Vitalicio.');
  const order = await lifetimeRpc<LifetimeOrder>('apply', { reference: transaction.reference,
    transactionId: transaction.id, status: transaction.status, amountInCents: transaction.amount_in_cents,
    currency: transaction.currency, email: transaction.customer_email, method: transaction.payment_method_type || null });
  return lifetimeReceipt(order);
}
