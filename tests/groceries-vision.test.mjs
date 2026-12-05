import test from 'node:test';
import assert from 'node:assert/strict';

test('a failed photo requires an explicit retry and a completed retry is cached', async t => {
  const requestId = 'a'.repeat(64);
  const retryId = 'b'.repeat(64);
  t.mock.method(console, 'warn', () => {});
  globalThis.Deno = {
    env: {get: name => ({SUPABASE_URL: 'https://db.example', POLZA_API_KEY: 'test'})[name]},
    serve() {},
  };
  t.after(() => { delete globalThis.Deno; });
  let reservation = {reserved: true, request_id: requestId};
  let providerCalls = 0;
  let receivedRetry;
  let cached;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/dash')) return Response.json({status: 'ok'});
    if (url.endsWith('/reserve_grocery_vision_attempt')) {
      receivedRetry = JSON.parse(init.body).p_retry;
      return Response.json(reservation);
    }
    if (url.startsWith('https://polza.ai/')) {
      assert.equal(JSON.parse(init.body).model, 'openai/gpt-4o-mini');
      providerCalls++;
      if (providerCalls === 1) throw new DOMException('Timed out', 'TimeoutError');
      return Response.json({choices: [{message: {content: '{"items":[{"name":"Молоко","price":80}]}'}}]});
    }
    if (url.includes('/grocery_vision_requests?')) {
      const row = JSON.parse(init.body);
      if (row.status === 'done') cached = row.response;
      return Response.json([row]);
    }
    assert.fail('Unexpected request: ' + url);
  });
  const {handler} = await import('../supabase/functions/groceries/index.ts');
  const analyze = retry => handler(new Request('https://db.example/groceries', {
    method: 'POST',
    headers: {'x-mk-key': 'test'},
    body: JSON.stringify({action: 'analyze', store: 'Дикси', observedOn: '2026-12-05',
      requestId, image: 'data:image/jpeg;base64,AAAA', retry}),
  }));

  const failed = await analyze();
  assert.equal(failed.status, 502);
  assert.equal((await failed.json()).retry, requestId);
  reservation = {reserved: false, status: 'failed', request_id: requestId};
  const replay = await analyze();
  assert.equal(replay.status, 409);
  assert.equal((await replay.json()).retry, requestId);
  assert.equal(providerCalls, 1);

  reservation = {reserved: true, request_id: retryId};
  const retried = await analyze(requestId);
  assert.equal(receivedRetry, requestId);
  assert.equal(retried.status, 200);
  assert.equal((await retried.json()).items[0].price, 80);
  reservation = {reserved: false, status: 'done', response: cached};
  assert.deepEqual(await (await analyze()).json(), cached);
  assert.equal(providerCalls, 2);
});
