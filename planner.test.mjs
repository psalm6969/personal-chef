import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createChefServer, createMenuGenerator } from './server.mjs';
import { createGigaChat } from './gigachat.mjs';
import { buildCandidatePools, scaleRecipe } from './recipe-catalog.mjs';
import { addDateRange, applyGenerated, calendarCellAt, datesFrom, datesInRange, generationTargets, initialState, migrateShoppingMarks, selectedDays, shoppingDay, shoppingDayDone, shoppingList } from './src/planner.mjs';
import { demoGenerate } from './src/generator.mjs';
import { catalogMatches, prepareCatalog } from './src/catalog.mjs';
import { cuisineNames } from './src/cuisines.mjs';
import ingredients from './src/ingredients-ru.json' with { type: 'json' };

test('menu fills a week or a month and preserves locked meals', () => {
  const state = initialState();
  const week = datesFrom('2026-11-24', 7);
  const month = datesFrom(week[0], 30);
  assert.equal(datesFrom('2026-02-30', 7).length, 0);
  assert.equal(generationTargets(state, week, false).length, 21);
  assert.equal(generationTargets(state, month, false).length, 90);

  const [{ key }, { key: skip }, ...remaining] = generationTargets(state, week, false);
  state.slots = { [key]: { kind: 'recipe', locked: true }, [skip]: { kind: 'skipped' } };
  assert.deepEqual(generationTargets(state, week, false), remaining);
  assert.equal(generationTargets(state, week, true).length, 20);
  state.slots = applyGenerated(state.slots, remaining, [{ key: remaining[0].key, kind: 'skipped' }]);
  assert.equal(state.slots[remaining[0].key].kind, 'skipped');
  assert.equal(generationTargets(state, week, false).length, 18);
});

test('demo replacement honors equipment, ingredients, time and specific dish exclusions', () => {
  const { settings } = initialState();
  const target = { key: '2026-11-24/dinner', date: '2026-11-24', meal: 'dinner' };
  const request = { targets: [target], settings: { ...settings, excluded: 'пита' }, blocked: [], recent: [], replacing: '' };
  const [item] = demoGenerate(request);
  assert.equal(item.recipe.name, 'Гречка с кабачком');
  assert.equal(item.recipe.ingredients[0].amount, 150);
  assert.equal(demoGenerate({ ...request, replacing: item.recipe.name })[0].kind, 'unavailable');
  assert.equal(demoGenerate({ ...request, targets: [{ ...target, previous: item.recipe.name }] })[0].kind, 'unavailable');
  assert.equal(demoGenerate({ ...request, blocked: [item.recipe.name] })[0].kind, 'unavailable');
  assert.equal(demoGenerate({ ...request, settings: { ...request.settings, limits: { dinner: 20 } } })[0].kind, 'unavailable');
});

test('a custom range can omit a day and regeneration touches only the chosen day', () => {
  const state = initialState();
  const range = datesInRange('2026-11-27', '2026-11-23');
  state.length = 'custom';
  state.customDays = range.filter((date) => date !== '2026-11-25');
  assert.deepEqual(selectedDays(state), ['2026-11-23', '2026-11-24', '2026-11-26', '2026-11-27']);
  assert.equal(generationTargets(state, selectedDays(state), false).length, 12);
  state.slots['2026-11-26/lunch'] = { kind: 'recipe', recipe: { name: 'Суп' }, locked: true };
  state.slots['2026-11-26/dinner'] = { kind: 'recipe', recipe: { name: 'Рис' } };
  const targets = generationTargets(state, ['2026-11-26'], true);
  assert.deepEqual(targets.map(({ key, previous }) => [key, previous]), [
    ['2026-11-26/breakfast', undefined], ['2026-11-26/dinner', 'Рис'],
  ]);
});

test('drag indices work across rows and the selected range retains other dates', () => {
  const days = datesFrom('2026-11-30', 42);
  const start = calendarCellAt(150, 66, 350, 44, 42);
  const end = calendarCellAt(25, 22, 350, 44, 42);
  assert.equal(start, 10);
  assert.equal(end, 0);
  assert.equal(calendarCellAt(50, -1, 350, 44, 42), -1);
  assert.equal(calendarCellAt(350, 22, 350, 44, 42), -1);
  const selected = [days[2], days[15]];
  assert.deepEqual(addDateRange(selected, days[start], days[end]), [...days.slice(0, 11), days[15]]);
});

test('catalog finds prefixes and aliases while suppressing selected entries', () => {
  const catalog = prepareCatalog(['Помидор', ['Помидор', 'Томат'], 'Томатный соус']);
  assert.deepEqual(catalogMatches(catalog, 'томат', []), ['Помидор', 'Томатный соус']);
  assert.deepEqual(catalogMatches(catalog, 'ТОМАТ', ['помидор']), ['Томатный соус']);
  assert.ok(prepareCatalog(ingredients).length >= 950);
  assert.ok(catalogMatches(prepareCatalog(cuisineNames), 'сычу', []).includes('Сычуаньская'));
  assert.ok(prepareCatalog(cuisineNames).length >= 350);
});

test('shopping keeps meal groups separate and migrates existing checked amounts', () => {
  const state = initialState();
  const day = '2026-11-24';
  const breakfast = day + '/breakfast';
  const dinner = day + '/dinner';
  state.slots[breakfast] = { kind: 'recipe', recipe: { ingredients: [{ name: 'Молоко', amount: 100, unit: 'мл' }] } };
  state.slots[dinner] = { kind: 'recipe', recipe: { ingredients: [{ name: 'Молоко', amount: 200, unit: 'мл' }] } };
  const [morning, lunch, evening] = shoppingDay(state.slots, day);
  assert.deepEqual([morning.items[0].amount, lunch.items.length, evening.items[0].amount], [100, 0, 200]);
  assert.equal(morning.items[0].id, evening.items[0].id);
  const id = morning.items[0].id;
  assert.equal(shoppingDayDone([morning, lunch, evening], { [breakfast]: { [id]: 100 }, [dinner]: { [id]: 200 } }), true);
  assert.equal(shoppingDayDone([morning, lunch, evening], { [breakfast]: { [id]: 100 }, [dinner]: { [id]: 199 } }), false);
  assert.equal(shoppingDayDone([lunch], {}), false);
  state.checked[day + '/7'] = { [id]: 150 };
  assert.deepEqual(migrateShoppingMarks(state), { [breakfast]: { [id]: 100 }, [dinner]: { [id]: 50 } });
});

test('shopping merges compatible units and counts preparation for leftovers once', () => {
  const slots = {
    '2026-11-24/dinner': { kind: 'recipe', recipe: { ingredients: [{ name: 'Рис', amount: 0.3, unit: 'кг' }] } },
    '2026-11-25/lunch': { kind: 'leftover', source: '2026-11-24/dinner', servings: 2 },
    '2026-11-25/dinner': { kind: 'recipe', recipe: { ingredients: [{ name: 'рис', amount: 50, unit: 'г' }] } },
    '2026-11-25/breakfast': { kind: 'recipe', recipe: { ingredients: [] } },
  };
  const dates = datesFrom('2026-11-24', 2);
  const list = shoppingList(slots, dates);
  assert.deepEqual(list.items.map(({ amount, unit }) => [amount, unit]), [[350, 'г']]);
  assert.deepEqual(list.incomplete, ['2026-11-25/breakfast']);
  slots['2026-11-25/lunch'].invalid = true;
  assert.ok(shoppingList(slots, dates).incomplete.includes('2026-11-25/lunch'));
});

test('mobile generation payload reaches the local API and invalid targets are rejected', async (t) => {
  const server = createChefServer(demoGenerate);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const state = initialState();
  const start = '2026-11-24';
  const request = {
    targets: generationTargets(state, [start], false),
    settings: state.settings, blocked: [], recent: [], wishes: '', adjustment: '', replacing: '', period: { start, length: 7 },
  };
  const url = 'http://127.0.0.1:' + server.address().port + '/generate';
  const post = (body) => fetch(url, { method: 'POST', body: JSON.stringify(body) });
  const response = await post(request);
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.equal(results.length, 3);
  assert.ok(results.every((result) => result.kind === 'recipe'));
  assert.equal((await post({ ...request, targets: [{ ...request.targets[0], date: '2026-12-30' }] })).status, 400);
  const later = '2026-11-26';
  const period = { dates: [start, later] };
  assert.equal((await post({ ...request, period })).status, 200);
  assert.equal((await post({ ...request, period, targets: generationTargets(state, ['2026-11-25'], false) })).status, 400);
});

test('structured AI response is decoded, then incompatible recipes are discarded', async (t) => {
  const fixture = demoGenerate({
    targets: [{ key: '2026-11-24/breakfast', date: '2026-11-24', meal: 'breakfast' }],
    settings: initialState().settings, recent: [], blocked: [], replacing: '',
  })[0];
  let modelRequest;
  const model = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    modelRequest = JSON.parse(body);
    const rejected = {
      key: '2026-11-24/dinner', kind: 'recipe',
      recipe: { ...fixture.recipe, name: 'Картофель в духовке', equipment: ['Духовка'] },
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'test-completion', object: 'chat.completion', created: 1, model: 'test-model',
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ results: [fixture, rejected] }) } }],
    }));
  });
  let modelUrl;
  const server = createChefServer(createMenuGenerator({
    CHEF_AI_PROVIDER: 'openai-compatible',
    get CHEF_AI_BASE_URL() { return modelUrl; },
    CHEF_AI_API_KEY: 'test-key',
    CHEF_AI_MODEL: 'test-model',
  }));
  for (const listener of [model, server]) {
    listener.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    t.after(() => new Promise((resolve) => listener.close(resolve)));
  }
  modelUrl = 'http://127.0.0.1:' + model.address().port;
  const start = '2026-11-24';
  const state = initialState();
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/generate', {
    method: 'POST',
    body: JSON.stringify({
      targets: generationTargets(state, [start], false),
      settings: state.settings, blocked: [], recent: [], wishes: 'Хочу простые завтраки', adjustment: '', replacing: '',
      period: { start, length: 7 },
    }),
  });
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.deepEqual(results.map((result) => result.kind), ['recipe', 'unavailable', 'unavailable']);
  assert.equal(modelRequest.response_format.type, 'json_schema');
  assert.match(modelRequest.messages.at(-1).content, /Хочу простые завтраки/);
});

test('GigaChat exchanges credentials, reuses its token and retries unauthorized completions', async (t) => {
  const start = '2026-11-24';
  const state = initialState();
  const targets = generationTargets(state, [start], false);
  const expected = demoGenerate({ targets, settings: state.settings, recent: [], blocked: [], replacing: '' });
  let authCalls = 0;
  let chatCalls = 0;
  const generate = createMenuGenerator({ GIGACHAT_CREDENTIALS: 'test-authorization-key' }, async (url, request) => {
    if (url.includes('/oauth')) {
      authCalls += 1;
      assert.equal(request.headers.Authorization, 'Basic test-authorization-key');
      assert.match(request.headers.RqUID, /^[0-9a-f-]{36}$/);
      assert.equal(new URLSearchParams(request.body).get('scope'), 'GIGACHAT_API_PERS');
      return { status: 200, body: JSON.stringify({ access_token: 'token-' + authCalls, expires_at: Date.now() + 1_800_000 }) };
    }
    chatCalls += 1;
    assert.equal(url, 'https://api.giga.chat/v1/chat/completions');
    assert.equal(request.headers.Authorization, 'Bearer token-' + authCalls);
    const body = JSON.parse(request.body);
    assert.equal(body.model, 'GigaChat-2-Max');
    assert.equal(body.response_format.type, 'json_schema');
    assert.equal(body.response_format.schema.properties.results.type, 'array');
    assert.match(body.messages[1].content, /Хочу простые завтраки/);
    if (chatCalls === 2) return { status: 401 };
    return { status: 200, body: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ results: expected }) } }] }) };
  });
  const server = createChefServer(generate);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/generate';
  const body = JSON.stringify({ targets, settings: state.settings, blocked: [], recent: [],
    wishes: 'Хочу простые завтраки', adjustment: '', replacing: '', period: { start, length: 7 } });
  for (let index = 0; index < 2; index += 1) {
    const response = await fetch(url, { method: 'POST', body });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).results, expected);
  }
  assert.equal(authCalls, 2);
  assert.equal(chatCalls, 3);
});

test('GigaChat refreshes expiring access tokens before sending a completion', async () => {
  let now = 1_800_000_000_000;
  let authCalls = 0;
  const gigaChat = createGigaChat({ credentials: 'test-key', scope: 'GIGACHAT_API_PERS', model: 'test-model' },
    async (url, request) => {
      if (url.includes('/oauth')) {
        authCalls += 1;
        return { status: 200, body: JSON.stringify({ access_token: 'token-' + authCalls, expires_at: now / 1000 + 1800 }) };
      }
      assert.equal(request.headers.Authorization, 'Bearer token-' + authCalls);
      return { status: 200, body: '{"choices":[{"message":{"content":"{}"}}]}' };
    }, () => now);
  const request = { system: 'test', prompt: 'test', schema: {} };
  await gigaChat(request);
  now += 1_750_000;
  await gigaChat(request);
  assert.equal(authCalls, 2);
});

test('catalog scales quantities and filters disliked dishes, products and cuisines', () => {
  const state = initialState();
  const start = '2026-11-29';
  const targets = generationTargets(state, [start], false).slice(0, 1);
  const [answer] = demoGenerate({ targets, settings: state.settings, blocked: [], recent: [], replacing: '' });
  const catalog = [{ ...answer.recipe, id: 'test:1', cuisine: 'Русская кухня', meals: ['breakfast'] }];
  const request = { targets, settings: state.settings, replacing: '', blocked: [], recent: [] };
  assert.equal(buildCandidatePools(catalog, request).get(targets[0].key).length, 1);
  for (const patch of [{ dislikedProducts: catalog[0].ingredients[0].name }, { dislikedDishes: catalog[0].name }, { dislikedCuisines: 'Русская' }]) {
    assert.deepEqual(buildCandidatePools(catalog, { ...request, settings: { ...request.settings, ...patch } }).get(targets[0].key), []);
  }
  const scaled = scaleRecipe(catalog[0], 4);
  assert.equal(scaled.ingredients[0].amount, catalog[0].ingredients[0].amount * 2);
  assert.equal(catalog[0].servings, 2);
});

test('menu generation sends catalog IDs, hydrates a complete recipe and preserves its source', async () => {
  const state = initialState();
  const start = '2026-11-29';
  const targets = generationTargets(state, [start], false).slice(0, 1);
  const [answer] = demoGenerate({ targets, settings: state.settings, blocked: [], recent: [], replacing: '' });
  const origin = { name: 'Test source', language: 'ru', url: 'https://example.test', license: 'CC BY 4.0' };
  const catalog = [{ ...answer.recipe, id: 'test:1', cuisine: 'Русская', meals: ['breakfast'], source: origin }];
  let calls = 0;
  const generator = createMenuGenerator({ GIGACHAT_CREDENTIALS: 'test' }, async (url, request) => {
    if (url.endsWith('/oauth')) return { status: 200, body: JSON.stringify({ access_token: 'test-token' }) };
    calls++;
    const reply = JSON.parse(request.body);
    assert.equal(reply.model, 'GigaChat-2');
    const prompt = JSON.parse(reply.messages[1].content);
    assert.deepEqual(prompt.targets[0].ids, [0]);
    assert.deepEqual(prompt.options[0], [0, catalog[0].name, 'Русская', catalog[0].minutes, null]);
    return { status: 200, body: JSON.stringify({ choices: [{ message: {
      content: JSON.stringify({ results: [{ key: targets[0].key, kind: 'recipe', id: 0 }] }),
    } }] }) };
  }, () => catalog);
  const result = await generator({ targets, settings: state.settings, replacing: '', blocked: [], recent: [], intent: 'plan',
    useCatalog: true, personalRecipes: [], wishes: '', adjustment: '', period: { dates: [start] } });
  assert.equal(calls, 1);
  assert.deepEqual(result[0].recipe.source, origin);
  assert.deepEqual(result[0].recipe.steps, catalog[0].steps);
});
