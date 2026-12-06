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

test('ordinary price is retained in the draft while uncertain promotional prices stay empty', async () => {
  const {normalizeVisionItems} = await import('../supabase/functions/groceries/index.ts');
  const ordinary = normalizeVisionItems([{name:'Молоко 3.2%',price:null,regularPrice:99.9,quantity:.9,unit:'л',conditions:'Без карты. Обычная цена.'}])[0];
  assert.equal(ordinary.price,99.9);
  assert.equal(ordinary.regularPrice,99.9);
  assert.equal(ordinary.quantity,.9);
  assert.equal(normalizeVisionItems([{name:'Творог',price:null,regularPrice:100,conditions:'По карте от 2 штук'}])[0].price,null);
  assert.equal(normalizeVisionItems([{name:'Творог',price:null,regularPrice:100,conditionsUnclear:true}])[0].price,null);
  assert.equal(normalizeVisionItems([{name:'Творог',price:80,regularPrice:100,conditions:'По карте'}])[0].price,80);
  assert.equal(normalizeVisionItems([{name:'Творог',price:null,regularPrice:null}])[0].price,null);
});

test('provider failures have actionable, distinct messages without provider payloads', async () => {
  const {providerFailureMessage} = await import('../supabase/functions/groceries/index.ts');
  assert.match(providerFailureMessage(401),/ключ/iu);
  assert.match(providerFailureMessage(402),/баланс/iu);
  assert.match(providerFailureMessage(429),/занят|позже/iu);
  assert.match(providerFailureMessage(503),/недоступ|позже/iu);
});

test('a provider balance failure returns an actionable error and explicit retry without a draft', async t => {
  const {handler} = await import('../supabase/functions/groceries/index.ts');
  t.mock.method(console,'warn',()=>{});
  let markedFailed=false;
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    if(url.endsWith('/dash'))return Response.json({status:'ok'});
    if(url.endsWith('/reserve_grocery_vision_attempt'))return Response.json({reserved:true,request_id:'c'.repeat(64)});
    if(url.startsWith('https://polza.ai/'))return Response.json({error:{message:'untrusted provider details'}},{status:402});
    if(url.includes('/grocery_vision_requests?')){markedFailed=JSON.parse(init.body).status==='failed';return Response.json([]);}
    assert.fail('Unexpected request: '+url);
  });
  const result=await handler(new Request('https://db.example/groceries',{method:'POST',headers:{'x-mk-key':'test'},body:JSON.stringify({action:'analyze',store:'Дикси',observedOn:'2026-12-06',requestId:'d'.repeat(64),image:'data:image/jpeg;base64,AAAA'})}));
  const body=await result.json();
  assert.equal(result.status,502);assert.equal(markedFailed,true);
  assert.match(body.message,/баланс/iu);assert.equal(body.retry,'c'.repeat(64));
  assert.equal(body.items,undefined);assert.doesNotMatch(body.message,/untrusted/);
});