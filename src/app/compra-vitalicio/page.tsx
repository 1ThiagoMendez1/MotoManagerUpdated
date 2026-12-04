import type { Metadata } from 'next';
import { lifetimeCheckoutReady } from '@/lib/payments/lifetime-checkout';
import LifetimePurchase from './LifetimePurchase';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Plan Vitalicio · Código fuente y montaje | MotoManager', robots: { index: false, follow: true } };
export default async function LifetimePurchasePage({ searchParams }: { searchParams: Promise<{ reference?: string; id?: string }> }) {
  const query = await searchParams;
  return <LifetimePurchase checkoutReady={lifetimeCheckoutReady()} reference={typeof query.reference === 'string' ? query.reference.slice(0,100) : ''} transactionId={typeof query.id === 'string' ? query.id.slice(0,150) : ''} />;
}
