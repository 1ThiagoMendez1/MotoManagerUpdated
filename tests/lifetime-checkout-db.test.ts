import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
const ref = () => 'MM-LIFE-' + randomBytes(16).toString('hex');
const hash = () => randomBytes(32).toString('hex');
test('lifetime purchases preserve the 10-million total, isolate receipts and apply verified events exactly once', async t => {
  const db = new PGlite();
  const rpc = async (action: string, data: any = {}) => (await db.query<{ result: any }>('SELECT public.lifetime_source_checkout($1,$2::jsonb) AS result', [action, JSON.stringify(data)])).rows[0].result;
  const buyer = { reference: ref(), name: 'Cliente de prueba', email: 'BUYER@example.test', phone: '573000000001', company: 'Taller de prueba', privacy: true, browserHash: hash(), requestHash: hash() };
  const payment = { reference: buyer.reference, transactionId: 'fixture-transaction-1', status: 'APPROVED', amountInCents: 1_000_000_000, currency: 'COP', email: 'buyer@example.test', method: 'PSE' };
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA motomanager_private; GRANT USAGE ON SCHEMA motomanager_private TO service_role;
      CREATE TABLE public.organizations(id text,settings jsonb); INSERT INTO public.organizations VALUES('existing','{"plan":"basic","isTrial":true}');`);
    await db.exec(await readFile(new URL('../supabase/migrations/20261204190021_lifetime_source_checkout.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261204194749_lifetime_source_price_10m.sql', import.meta.url), 'utf8'));
    await t.test('private records and every RPC action are inaccessible to browser roles', async () => {
      for (const role of ['anon', 'authenticated']) {
        await db.exec('SET ROLE ' + role);
        for (const action of ['create', 'get', 'check', 'apply', 'list']) await assert.rejects(() => rpc(action, buyer), /permission denied/);
        await assert.rejects(() => db.query('SELECT * FROM motomanager_private.lifetime_source_checkouts'), /permission denied/);
        await db.exec('RESET ROLE');
      }
    });
    await db.exec('SET ROLE service_role');
    await t.test('only an immutable full-price quote is issued and double clicks reuse it', async () => {
      const order = await rpc('create', { ...buyer, amountInCents: 1 });
      assert.equal(Number(order.amount_in_cents), 1_000_000_000); assert.equal(order.customer_email, 'buyer@example.test');
      assert.equal(order.status, 'CREATED'); assert.equal(order.privacy_accepted_at !== null, true);
      assert.equal((await rpc('create', { ...buyer, reference: ref() })).reference, buyer.reference);
      await assert.rejects(() => rpc('create', { ...buyer, privacy: false }), /Invalid checkout request/);
      assert.equal(await rpc('get', { reference: buyer.reference, browserHash: hash() }), null);
      assert.equal(await rpc('get', { reference: buyer.reference }), null);
      assert.equal((await rpc('get', buyer)).reference, buyer.reference);
    });
    await t.test('receipt verification is rate limited without changing payment state', async () => {
      assert.equal(await rpc('check', { ...buyer, browserHash: hash() }), null);
      assert.equal((await rpc('check', buyer)).status, 'CREATED');
      assert.equal(await rpc('check', buyer), null);
    });
    await t.test('wrong reference, amount, currency, payer or status cannot confirm a purchase', async () => {
      for (const change of [{ reference: ref() }, { amountInCents: 10_000_000 }, { amountInCents: 100 }, { currency: 'USD' }, { email: 'another@example.test' }, { status: 'CREATED' }, { status: null }, { transactionId: '' }])
        await assert.rejects(() => rpc('apply', { ...payment, ...change }), /Unknown lifetime|does not match/);
      assert.equal((await rpc('get', buyer)).status, 'CREATED');
      assert.equal((await rpc('list'))[0].paid_at, null);
    });
    await t.test('pending and declined states preserve the quote and never mark it paid', async () => {
      await rpc('apply', { ...payment, status: 'PENDING' });
      assert.equal((await rpc('create', { ...buyer, reference: ref() })).reference, buyer.reference);
      await rpc('apply', { ...payment, status: 'DECLINED' });
      assert.equal((await rpc('apply', { ...payment, status: 'PENDING' })).status, 'DECLINED');
      assert.equal((await rpc('list'))[0].paid_at, null);
    });
    await t.test('approval and webhook retries preserve one receipt and a single paid timestamp', async () => {
      const approved = await rpc('apply', payment);
      assert.equal(approved.status, 'APPROVED'); assert.ok(approved.paid_at);
      const duplicate = await rpc('apply', payment);
      assert.equal(duplicate.paid_at, approved.paid_at); assert.equal(duplicate.updated_at, approved.updated_at);
      assert.equal((await rpc('apply', { ...payment, status: 'PENDING' })).status, 'APPROVED');
      assert.equal((await rpc('create', { ...buyer, reference: ref() })).reference, buyer.reference);
      await assert.rejects(() => rpc('apply', { ...payment, transactionId: 'other-payment' }), /another transaction/);
      assert.equal((await rpc('list')).length, 1);
    });
    await t.test('a transaction cannot be reused for a different buyer and purchase attempts are bounded', async () => {
      const other = { ...buyer, reference: ref(), browserHash: hash(), requestHash: hash() };
      await rpc('create', other);
      await assert.rejects(() => rpc('apply', { ...payment, reference: other.reference }), /unique constraint/);
      const rate = { ...buyer, requestHash: hash(), browserHash: hash() };
      for (let i = 0; i < 5; i++) await rpc('create', { ...rate, reference: ref(), name: 'Cliente ' + i });
      assert.equal((await rpc('create', { ...rate, reference: ref(), name: 'Intento adicional' })).error, 'limited');
    });
    await db.exec('RESET ROLE');
    assert.deepEqual((await db.query<any>('SELECT settings FROM organizations')).rows[0].settings, { plan: 'basic', isTrial: true });
    const { rows } = await db.query<any>("SELECT relrowsecurity FROM pg_class WHERE oid='motomanager_private.lifetime_source_checkouts'::regclass");
    assert.equal(rows[0].relrowsecurity, true);
  } finally { await db.close(); }
});

test('the price migration preserves old quotes and issues a fresh 10-million quote', async () => {
  const db = new PGlite();
  const rpc = async (action: string, data: any) => (await db.query<any>('SELECT public.lifetime_source_checkout($1,$2::jsonb) AS result', [action, JSON.stringify(data)])).rows[0].result;
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA motomanager_private; GRANT USAGE ON SCHEMA motomanager_private TO service_role;');
    await db.exec(await readFile(new URL('../supabase/migrations/20261204190021_lifetime_source_checkout.sql', import.meta.url), 'utf8'));
    const buyer = { reference: ref(), name: 'Historic buyer', email: 'history@example.test', phone: '573000000001', privacy: true, browserHash: hash(), requestHash: hash() };
    const old = await rpc('create', buyer);
    assert.equal(Number(old.amount_in_cents), 2_500_000_000);
    await db.exec(await readFile(new URL('../supabase/migrations/20261204194749_lifetime_source_price_10m.sql', import.meta.url), 'utf8'));
    assert.deepEqual(await rpc('get', buyer), old);
    const fresh = await rpc('create', { ...buyer, reference: ref() });
    assert.notEqual(fresh.reference, old.reference); assert.equal(Number(fresh.amount_in_cents), 1_000_000_000);
    const approved = await rpc('apply', { reference: old.reference, transactionId: 'historic-transaction', status: 'APPROVED', amountInCents: 2_500_000_000, currency: 'COP', email: buyer.email });
    assert.equal(approved.status, 'APPROVED'); assert.equal(Number(approved.amount_in_cents), 2_500_000_000);
  } finally { await db.close(); }
});
