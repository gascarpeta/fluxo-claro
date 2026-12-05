import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const base = process.env.APP_URL ?? 'http://localhost:8081';
async function post(path, data, status = 200) {
  const response = await fetch(base + '/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}
async function get(path) {
  const response = await fetch(base + '/api/' + path);
  assert.equal(response.status, 200);
  return response.json();
}

test('fluxo completo com PostgreSQL', async () => {
  let ready = false;
  for (let attempt = 0; attempt < 40 && !ready; attempt++) {
    ready = await fetch(base + '/health').then((response) => response.ok, () => false);
    if (!ready) await delay(1000);
  }
  assert.ok(ready, 'Aplicação indisponível');
  const html = await (await fetch(base)).text();
  assert.match(html, /id="create"/);
  const script = await fetch(base + '/app.js');
  assert.equal(script.status, 200);
  assert.match(await script.text(), /fetch/);

  const path = 'entries?from=2026-12-01&to=2026-12-31';
  const initial = await get(path);
  const input = { key: randomUUID(), memo: 'Serviço', day: '2026-12-05', cents: 15990 };
  const entry = await post('entries', input);
  assert.deepEqual(await post('entries', input), entry);
  await post('entries', { ...input, cents: 100 }, 409);
  await post('entries', { ...input, key: randomUUID(), cents: 0 }, 400);
  assert.equal((await get(path)).balance, initial.balance + input.cents);
  const reversals = await Promise.all([
    post('entries/' + entry.id + '/reverse', {}),
    post('entries/' + entry.id + '/reverse', {})
  ]);
  assert.deepEqual(reversals[0], reversals[1]);
  const final = await get(path);
  assert.equal(final.balance, initial.balance);
  assert.ok(final.items.find((item) => item.id === entry.id).reversed);
  assert.equal(final.items.find((item) => item.id === reversals[0].id).reversalOf, entry.id);

});
