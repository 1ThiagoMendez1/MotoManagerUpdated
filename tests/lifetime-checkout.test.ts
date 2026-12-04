import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lifetimeBuyerSchema } from '../src/lib/payments/lifetime-shared';
import { isDatabaseMutation } from '../src/lib/supabase/transport';

test('the one-time purchase validates contact and explicit purchase-purpose consent without accepting a client price', () => {
  const buyer = { name: 'Cliente de prueba', email: ' BUYER@example.test ', phone: '300 000 0001', privacy: true };
  const valid = lifetimeBuyerSchema.parse(buyer);
  assert.equal(valid.email, 'buyer@example.test'); assert.equal(valid.phone, '573000000001');
  for (const change of [{ amountInCents: 100 }, { privacy: false }, { phone: '1' }, { email: 'not-an-email' }])
    assert.equal(lifetimeBuyerSchema.safeParse({ ...buyer, ...change }).success, false);
  assert.equal(isDatabaseMutation('https://api.example.test/rest/v1/rpc/lifetime_source_checkout', 'POST'), false);
});
test('the real API and signed webhook enforce immutable totals, private receipts and independently verified approval', () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('./lifetime-checkout-server-fixture.ts', import.meta.url))], { encoding: 'utf8', timeout: 60000 });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /LIFETIME_CHECKOUT_PROTOCOL_OK/);
});
