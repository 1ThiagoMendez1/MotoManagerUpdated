import { NextRequest, NextResponse } from 'next/server';
import { LIFETIME_SOURCE_PLAN } from '@/lib/constants/lifetime-source-plan';
import { analyticsClientIp } from '@/lib/analytics/web-http';
import { LIFETIME_CHECKOUT_COOKIE, lifetimeBuyerSchema, lifetimeReferencePattern } from '@/lib/payments/lifetime-shared';
import { applyLifetimeTransaction, checkoutForLifetimeOrder, createLifetimeCheckout, lifetimeBrowserHash, lifetimeCheckoutReady, lifetimeOrigin, lifetimeReceipt, lifetimeRpc, newLifetimeBrowser, type LifetimeOrder } from '@/lib/payments/lifetime-checkout';
import { fetchWompiTransaction } from '@/lib/payments/wompi-config';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' } });
const tokenFor = (request: NextRequest) => request.cookies.get(LIFETIME_CHECKOUT_COOKIE)?.value || '';
const validToken = (token: string) => /^[\w-]{43}$/.test(token);

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== lifetimeOrigin() || request.headers.get('sec-fetch-site') === 'cross-site' ||
    !request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Abre la compra desde MotoManager.' }, 403);
  if (!lifetimeCheckoutReady()) return json({ error: 'El pago en línea no está disponible temporalmente.' }, 503);
  let input: unknown;
  try {
    if (!request.body || Number(request.headers.get('content-length') || 0) > 4096) return json({ error: 'Solicitud no válida.' }, 400);
    const reader = request.body.getReader(); let size = 0; const chunks: Uint8Array[] = [];
    try { for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength;
      if (size > 4096) { await reader.cancel(); return json({ error: 'Solicitud no válida.' }, 400); } chunks.push(value); }
    } finally { reader.releaseLock(); }
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch { return json({ error: 'Solicitud no válida.' }, 400); }
  const parsed = lifetimeBuyerSchema.safeParse(input);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message || 'Revisa los datos de contacto.' }, 400);
  const previous = tokenFor(request), browser = validToken(previous) ? previous : newLifetimeBrowser();
  try {
    const ip = analyticsClientIp(request.headers, process.env.ANALYTICS_CLIENT_IP_HEADER || 'x-real-ip') || 'unknown';
    const result = await createLifetimeCheckout(parsed.data, browser, ip);
    if ('limited' in result) return json({ error: 'Alcanzaste el límite de intentos. Espera unos minutos antes de intentar de nuevo.' }, 429);
    const response = json(result);
    response.cookies.set(LIFETIME_CHECKOUT_COOKIE, browser, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
    return response;
  } catch { return json({ error: 'No pudimos preparar la compra. Si ya pagaste, conserva tu comprobante y vuelve a verificar.' }, 503); }
}

export async function GET(request: NextRequest) {
  const reference = request.nextUrl.searchParams.get('reference') || '', browser = tokenFor(request);
  if (!validToken(browser) || !lifetimeReferencePattern.test(reference)) return json({ error: 'No encontramos esta compra en este navegador. Si ya pagaste, conserva tu comprobante y comunícate con MotoManager.' }, 404);
  try {
    const order = await lifetimeRpc<LifetimeOrder | null>('get', { reference, browserHash: lifetimeBrowserHash(browser) });
    if (!order) return json({ error: 'No encontramos esta compra en este navegador.' }, 404);
    const id = request.nextUrl.searchParams.get('id') || order.transaction_id;
    if (id && !/^[a-zA-Z0-9-]{1,150}$/.test(id)) return json({ error: 'Identificador de pago no válido.' }, 400);
    if (id && order.status !== 'APPROVED') {
      const claim = await lifetimeRpc<LifetimeOrder | null>('check', { reference, browserHash: lifetimeBrowserHash(browser) });
      if (!claim) return json({ receipt: lifetimeReceipt(order) });
      const verified = await fetchWompiTransaction(id);
      if (verified.reference !== reference) return json({ error: 'El pago no corresponde a esta compra.' }, 400);
      return json({ receipt: await applyLifetimeTransaction(verified) });
    }
    return json({ receipt: lifetimeReceipt(order), ...(order.status === 'CREATED' && Number(order.amount_in_cents) === LIFETIME_SOURCE_PLAN.amountInCents && lifetimeCheckoutReady() ? { checkout: checkoutForLifetimeOrder(order) } : {}) });
  } catch { return json({ error: 'No pudimos confirmar el estado. Conserva el comprobante y vuelve a verificar sin pagar otra vez.' }, 503); }
}
