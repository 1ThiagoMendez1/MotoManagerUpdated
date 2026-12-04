// Every HTTP request is intercepted. The real API handlers and migration run
// against a disposable PostgreSQL engine; no live payer or Wompi transaction.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire, Module } from 'node:module';
import { PGlite } from '@electric-sql/pglite';
import { NextRequest } from 'next/server';
import { LIFETIME_CHECKOUT_COOKIE } from '../src/lib/payments/lifetime-shared';

// Next supplies React.cache and the server-only marker through its bundler.
// This standalone Node process has neither Next's request runtime nor bundler.
const require = createRequire(import.meta.url);
const marker = require.resolve('server-only'), markerModule = new Module(marker);
markerModule.exports = {}; markerModule.loaded = true; require.cache[marker] = markerModule;
const react = require('react'); react.cache ||= (fn: any) => fn;

Object.assign(process.env, { CACHE_ENABLED: 'false', NEXT_PUBLIC_SUPABASE_URL: 'https://supabase.lifetime.test',
  SUPABASE_INTERNAL_URL: 'https://supabase.lifetime.test', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-role-key',
  NEXT_PUBLIC_APP_URL: 'https://motomanager.example.test', WOMPI_ENVIRONMENT: 'sandbox',
  WOMPI_PUBLIC_KEY: 'pub_test_lifetime_fixture', WOMPI_PRIVATE_KEY: 'prv_test_lifetime_fixture',
  WOMPI_INTEGRITY_SECRET: 'test_integrity_lifetime_fixture', WOMPI_EVENTS_SECRET: 'test_events_lifetime_fixture' });
const db = new PGlite();
const transactions = new Map<string, any>();
let providerReads = 0;
globalThis.fetch = async (input: any, options: any = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url || input.toString());
  if (url.hostname === 'supabase.lifetime.test' && url.pathname.endsWith('/rpc/lifetime_source_checkout')) {
    const body = JSON.parse(options.body);
    try {
      const result = await db.query<{ result: any }>('SELECT public.lifetime_source_checkout($1,$2::jsonb) AS result', [body.p_action, JSON.stringify(body.p_data)]);
      return Response.json(result.rows[0].result);
    } catch (error: any) { return Response.json({ code: error.code || '22023', message: 'Fixture database rejected operation' }, { status: 400 }); }
  }
  if (url.hostname === 'sandbox.wompi.co' && url.pathname.startsWith('/v1/transactions/')) {
    providerReads++; assert.equal(options.headers.Authorization, 'Bearer prv_test_lifetime_fixture');
    const transaction = transactions.get(url.pathname.split('/').pop()!);
    return transaction ? Response.json({ data: transaction }) : Response.json({ error: {} }, { status: 404 });
  }
  throw new Error('Unexpected destination: ' + url.origin + url.pathname);
};
const origin = 'https://motomanager.example.test';
const buyer = { name: 'Comprador de prueba', email: 'buyer@example.test', phone: '3000000001', company: 'Taller sintético', privacy: true };
const postRequest = (body: any = buyer, cookie = '', from = origin) => new NextRequest(origin + '/api/lifetime/checkout', {
  method: 'POST', headers: { origin: from, 'content-type': 'application/json', 'x-real-ip': '8.8.8.8', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body),
});
const lookup = (reference: string, cookie: string, id?: string) => new NextRequest(origin + '/api/lifetime/checkout?' + new URLSearchParams({ reference, ...(id ? { id } : {}) }), { headers: cookie ? { cookie } : {} });
function event(transaction: any) {
  const timestamp = 1796439600, properties = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
  const checksum = createHash('sha256').update(transaction.id + transaction.status + transaction.amount_in_cents + timestamp + process.env.WOMPI_EVENTS_SECRET).digest('hex');
  return { event: 'transaction.updated', environment: 'test', data: { transaction }, timestamp, signature: { properties, checksum } };
}
const eventRequest = (payload: any) => new Request(origin + '/api/wompi/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
async function main() {
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA motomanager_private; GRANT USAGE ON SCHEMA motomanager_private TO service_role;
      CREATE TABLE public.organizations(id text,settings jsonb); INSERT INTO public.organizations VALUES('untouched','{"plan":"basic","isTrial":true}');`);
    await db.exec(await readFile(new URL('../supabase/migrations/20261204190021_lifetime_source_checkout.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261204194749_lifetime_source_price_10m.sql', import.meta.url), 'utf8'));
    const { GET, POST } = await import('../src/app/api/lifetime/checkout/route');
    assert.equal((await POST(postRequest(buyer, '', 'https://attacker.test'))).status, 403);
    assert.equal((await POST(postRequest({ ...buyer, amountInCents: 1 }))).status, 400);
    assert.equal((await POST(postRequest({ ...buyer, privacy: false }))).status, 400);
    const created = await POST(postRequest()); assert.equal(created.status, 200);
    const result = await created.json(); const token = created.cookies.get(LIFETIME_CHECKOUT_COOKIE)!.value;
    const cookie = LIFETIME_CHECKOUT_COOKIE + '=' + token;
    assert.match(created.headers.get('set-cookie')!, /HttpOnly/); assert.match(created.headers.get('set-cookie')!, /Secure/); assert.match(created.headers.get('set-cookie')!, /SameSite=lax/i);
    assert.match(created.headers.get('cache-control')!, /no-store/);
    assert.equal(result.checkout.amountInCents, 1_000_000_000); assert.equal(result.receipt.amount, 10_000_000);
    assert.equal(result.checkout.customerEmail, buyer.email);
    assert.equal(result.checkout.signature, createHash('sha256').update(result.checkout.reference + '1000000000COPtest_integrity_lifetime_fixture').digest('hex'));
    assert.equal(result.checkout.redirectUrl, origin + '/compra-vitalicio?reference=' + result.receipt.reference);
    assert.doesNotMatch(JSON.stringify(result), /prv_test|test_integrity|test_events|browser_hash|request_hash/);
    const reference = result.receipt.reference;
    assert.equal((await (await POST(postRequest(buyer, cookie))).json()).receipt.reference, reference);
    assert.equal((await GET(lookup(reference, ''))).status, 404);
    assert.equal((await GET(lookup(reference, LIFETIME_CHECKOUT_COOKIE + '=' + 'b'.repeat(43)))).status, 404);
    assert.equal(providerReads, 0);
    const tx = { id: 'fixture-lifetime-transaction', reference, status: 'PENDING', amount_in_cents: 1_000_000_000, currency: 'COP', customer_email: buyer.email, payment_method_type: 'PSE' };
    transactions.set(tx.id, tx);
    const pending = await GET(lookup(reference, cookie, tx.id)); assert.equal(pending.status, 200);
    assert.equal((await pending.json()).receipt.status, 'PENDING'); assert.equal(providerReads, 1);
    await GET(lookup(reference, cookie, tx.id)); assert.equal(providerReads, 1, 'receipt polling cannot repeatedly call the provider inside the lease');
    const duplicate = await (await POST(postRequest(buyer, cookie))).json();
    assert.equal(duplicate.receipt.status, 'PENDING'); assert.equal(duplicate.checkout, undefined);
    const { POST: webhook } = await import('../src/app/api/wompi/webhook/route');
    const approved = { ...tx, status: 'APPROVED' };
    const forged = event(approved); forged.signature.checksum = '0'.repeat(64);
    assert.equal((await webhook(eventRequest(forged))).status, 400); assert.equal(providerReads, 1);
    // Even a signed payload cannot override the independently fetched status.
    assert.equal((await (await webhook(eventRequest(event(approved)))).json()).status, 'PENDING');
    transactions.set(tx.id, approved);
    assert.equal((await (await webhook(eventRequest(event(approved)))).json()).status, 'APPROVED');
    const stored = (await db.query<any>('SELECT * FROM motomanager_private.lifetime_source_checkouts')).rows[0];
    assert.ok(stored.paid_at); const stamp = stored.paid_at.toISOString();
    assert.equal(Number(stored.amount_in_cents), 1_000_000_000); assert.notEqual(stored.browser_hash, token);
    assert.equal((await webhook(eventRequest(event(approved)))).status, 200);
    const receipt = await (await GET(lookup(reference, cookie, tx.id))).json();
    assert.equal(receipt.receipt.status, 'APPROVED'); assert.equal(receipt.receipt.fulfillment, 'awaiting_setup');
    assert.doesNotMatch(JSON.stringify(receipt), /buyer@example|Comprador|browser_hash|sourceCode|download/i);
    assert.equal(receipt.checkout, undefined);
    assert.equal((await (await POST(postRequest(buyer, cookie))).json()).checkout, undefined);
    const after = (await db.query<any>('SELECT * FROM motomanager_private.lifetime_source_checkouts')).rows;
    assert.equal(after.length, 1); assert.equal(after[0].paid_at.toISOString(), stamp);
    assert.deepEqual((await db.query<any>('SELECT settings FROM organizations')).rows[0].settings, { plan: 'basic', isTrial: true });
    const parameters: Record<string, string> = {}; let submitted = false;
    const previousDocument = globalThis.document;
    globalThis.document = { body: { appendChild() {} }, createElement(tag: string) {
      if (tag === 'form') return { appendChild(input: any) { parameters[input.name] = input.value; }, submit() { submitted = true; } };
      return {};
    } } as any;
    try {
      const { openWompiCheckout } = await import('../src/lib/payments/wompi-checkout');
      openWompiCheckout(result.checkout); assert.equal(parameters['amount-in-cents'], '1000000000'); assert.equal(parameters.currency, 'COP'); assert.equal(submitted, true);
    } finally { globalThis.document = previousDocument; }
    console.log('LIFETIME_CHECKOUT_PROTOCOL_OK');
  } finally { await db.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
