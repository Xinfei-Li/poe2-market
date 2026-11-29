import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './server/market-worker.ts';
import { initialArchive } from './src/lib/archive-data.ts';
const origin = 'https://poe2.page';
const sessions = new Map();
let saved = [];
let count = 0;
const env = {
  ADMIN_PASSWORD: 'test-only-secret',
  ASSETS: {
    async fetch(r) {
      return new Response(new URL(r.url).pathname);
    },
  },
  DB: {
    prepare(sql) {
      return {
        bind(...v) {
          this.v = v;
          return this;
        },
        async first() {
          const v = this.v;
          if (sql.startsWith('SELECT token'))
            return sessions.get(v[0]) > v[1] ? { token: v[0] } : null;
          if (sql.startsWith('INSERT INTO attempts')) return { count: ++count };
          throw Error(sql);
        },
        async all() {
          return { results: saved };
        },
        async run() {
          const v = this.v;
          if (sql.startsWith('INSERT INTO sessions')) sessions.set(v[0], v[1]);
          if (sql.startsWith('DELETE FROM attempts')) count = 0;
          if (sql.startsWith('DELETE FROM sessions WHERE token')) sessions.delete(v[0]);
          if (sql.startsWith('INSERT INTO archives')) saved = [{ data: v[2], updated_at: v[3] }];
          return {};
        },
      };
    },
  },
};
const request = (path, options = {}) => worker.fetch(new Request(origin + path, options), env);
test('route isolation, public read, server-side auth, copy validation and logout', async () => {
  assert.equal((await request('/')).status, 308);
  assert.equal((await request('/')).headers.get('location'), origin + '/market/');
  assert.equal((await request('/marketplace')).status, 404);
  assert.equal((await request('/market')).headers.get('location'), origin + '/market/');
  assert.equal(await (await request('/market/editor')).text(), '/index.html');
  assert.equal(await (await request('/market/act4.webp')).text(), '/act4.webp');
  assert.equal((await (await request('/market/api/archives')).json()).isAdmin, false);
  const write = {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(initialArchive),
  };
  assert.equal((await request('/market/api/archives', write)).status, 403);
  const bad = await request('/market/login', {
    method: 'POST',
    headers: { origin },
    body: 'password=bad',
  });
  assert.equal(bad.headers.get('set-cookie'), null);
  const login = await request('/market/login', {
    method: 'POST',
    headers: { origin },
    body: 'password=test-only-secret',
  });
  assert.equal(login.status, 303);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Strict/);
  assert.equal(
    (await (await request('/market/api/archives', { headers: { cookie } })).json()).isAdmin,
    true,
  );
  assert.equal(
    (
      await request('/market/api/archives', {
        ...write,
        headers: { ...write.headers, cookie, origin: 'https://evil.example' },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request('/market/api/archives', {
        ...write,
        headers: { ...write.headers, cookie },
        body: '{}',
      })
    ).status,
    400,
  );
  assert.equal(
    (await request('/market/api/archives', { ...write, headers: { ...write.headers, cookie } }))
      .status,
    200,
  );
  assert.equal((await (await request('/market/api/archives')).json()).archives.length, 1);
  await request('/market/logout', { method: 'POST', headers: { origin, cookie } });
  assert.equal(
    (await (await request('/market/api/archives', { headers: { cookie } })).json()).isAdmin,
    false,
  );
  for (let i = 0; i < 5; i++)
    await request('/market/login', { method: 'POST', headers: { origin }, body: 'password=bad' });
  assert.equal(
    (await request('/market/login', { method: 'POST', headers: { origin }, body: 'password=bad' }))
      .status,
    429,
  );
});

test('all stat labels survive JSON validation; legacy rows remain unlabelled', async () => {
  const { archiveSchema, statTags } = await import('./src/lib/archive-data.ts');
  for (const tag of statTags) {
    const a = structuredClone(initialArchive);
    a.groups[0].rows[0].tag = tag;
    assert.equal(archiveSchema.parse(JSON.parse(JSON.stringify(a))).groups[0].rows[0].tag, tag);
  }
  const legacy = structuredClone(initialArchive);
  delete legacy.groups[0].rows[0].tag;
  assert.equal(archiveSchema.parse(legacy).groups[0].rows[0].tag, undefined);
  legacy.groups[0].rows[0].tag = 'invalid';
  assert.equal(archiveSchema.safeParse(legacy).success, false);
});

test('real long link import preserves groups, numbers, tags and disabled states', async () => {
  const { decodeTradeInput, convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const { fallbackDictionary } = await import('./src/data/trade-dictionary.ts');
  const decoded = await decodeTradeInput(initialArchive.source);
  const { archive, warnings } = convertTradeQuery(
    decoded.data,
    decoded.source,
    decoded.league,
    fallbackDictionary,
  );
  assert.equal(archive.groups.length, 8);
  assert.equal(archive.groups[0].type, 'WEIGHTED SUM');
  assert.equal(archive.groups[0].min, '52');
  assert.equal(archive.groups[1].rows[0].enabled, false);
  assert.equal(archive.groups[1].rows[3].min, '2');
  assert.equal(archive.groups[7].rows[0].tag, 'implicit');
  assert.equal(archive.groups[7].rows[0].min, '10');
  assert.equal(archive.league, 'Forbidden Rites');
  assert.deepEqual(JSON.parse(archive.importedQuery), decoded.data);
  assert.equal(warnings.filter((x) => x.includes('未匹配')).length, 0);
  const { archiveSchema } = await import('./src/lib/archive-data.ts');
  assert.equal(
    archiveSchema.parse(JSON.parse(JSON.stringify(archive))).importedQuery,
    archive.importedQuery,
  );
});

test('zero, weights, options and unknown logic remain recoverable without silent conversion', async () => {
  const { decodeTradeInput, convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const query = {
    query: {
      stats: [
        {
          type: 'weight',
          disabled: true,
          value: { min: 0, max: 5 },
          filters: [
            {
              id: 'crafted.unknown',
              disabled: true,
              value: { min: 0, max: 9, weight: -2, option: 'x' },
            },
          ],
        },
        { type: 'or', filters: [] },
        { type: 'future_logic', filters: [] },
      ],
      filters: {
        type_filters: {
          disabled: true,
          filters: { category: { option: 'weapon.bow' }, ilvl: { min: 0, max: 80 } },
        },
      },
    },
  };
  const decoded = await decodeTradeInput(JSON.stringify(query));
  const { archive, warnings } = convertTradeQuery(decoded.data);
  assert.equal(archive.category, '武器');
  assert.equal(archive.groups[0].min, '0');
  assert.equal(archive.groups[0].rows[0].weight, '-2');
  assert.equal(archive.groups[0].rows[0].tag, 'crafted');
  assert.equal(archive.groups[0].rows[0].text, 'crafted.unknown');
  assert.equal(archive.groups[0].enabled, false);
  assert.equal(archive.groups[1].type, 'COUNT');
  assert.equal(archive.groups[1].min, '1');
  assert.ok(warnings.some((x) => x.includes('future_logic')));
  assert.equal(archive.sections[0].rows.find((r) => r.text === 'Item Level').min, '0');
  assert.equal(archive.sections[0].rows.find((r) => r.text === 'Item Category').enabled, false);
  assert.deepEqual(JSON.parse(archive.importedQuery), query);
  await assert.rejects(() =>
    decodeTradeInput('https://evil.example/trade2/search/poe2/League/H4sIxxx'),
  );
  await assert.rejects(
    () => decodeTradeInput('https://www.pathofexile.com/trade2/search/poe2/League/shortID'),
    /短链接/,
  );
  await assert.rejects(() =>
    decodeTradeInput('https://www.pathofexile.com/trade2/search/poe2/League/H4sIbroken'),
  );
  assert.throws(() => convertTradeQuery({ foo: 'bar' }));
});

test('user ring link resolves all 44 rows from uploaded official stats without networking', async () => {
  const { readFileSync } = await import('node:fs');
  const { decodeTradeInput, convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const { fallbackDictionary } = await import('./src/data/trade-dictionary.ts');
  const decoded = await decodeTradeInput(
    readFileSync(new URL('./fixtures/ring-link.txt', import.meta.url), 'utf8'),
  );
  const { archive, warnings } = convertTradeQuery(
    decoded.data,
    decoded.source,
    decoded.league,
    fallbackDictionary,
  );
  assert.equal(archive.groups.length, 6);
  assert.equal(
    archive.groups.reduce((n, g) => n + g.rows.length, 0),
    44,
  );
  assert.equal(
    warnings.some((x) => x.includes('未匹配')),
    false,
  );
  assert.equal(archive.groups[0].rows[0].text, '# to maximum Mana');
  assert.equal(archive.groups[0].rows[0].min, '150');
  assert.equal(archive.groups[0].rows[3].tag, 'fractured');
  assert.equal(archive.groups[0].rows[3].enabled, false);
  assert.equal(archive.groups[1].min, '2');
  assert.equal(archive.groups[3].min, '30');
  assert.equal(archive.groups[4].min, '3');
  assert.equal(archive.category, '首饰');
});

test('import uses complete standard form and updates current archive identity', async () => {
  const { normaliseSections, applyTradeImport, officialTradeUrl } =
    await import('./src/lib/archive-form.ts');
  const { convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const incoming = convertTradeQuery({
    stats: [],
    filters: {
      type_filters: {
        filters: { category: { option: 'accessory.ring' }, rarity: { option: 'nonunique' } },
      },
    },
  }).archive;
  assert.deepEqual(
    incoming.sections.map((s) => s.name),
    initialArchive.sections.map((s) => s.name),
  );
  assert.equal(incoming.sections[0].rows.find((r) => r.text === 'Item Category').min, 'Ring');
  assert.equal(
    incoming.sections[0].rows.find((r) => r.text === 'Item Rarity').min,
    'Any Non-Unique',
  );
  assert.equal(incoming.sections[1].rows.find((r) => r.text === 'Damage').min, '');
  const current = {
    ...structuredClone(initialArchive),
    title: '我的戒指',
    id: 'existing',
    notes: '我的备注',
  };
  const imported = applyTradeImport(current, incoming);
  assert.equal(imported.id, 'existing');
  assert.equal(imported.title, '我的戒指');
  assert.ok(imported.notes.includes('我的备注'));
  assert.notEqual(applyTradeImport(current, incoming, true).id, 'existing');
  const legacy = normaliseSections([
    {
      name: 'type_filters',
      rows: [{ id: 'r', text: 'rarity', min: 'rare', max: '', enabled: true, weight: '' }],
    },
  ]);
  assert.equal(legacy.length, initialArchive.sections.length);
  assert.equal(legacy[0].rows.find((r) => r.text === 'Item Rarity').min, 'Rare');
  assert.equal(officialTradeUrl('javascript:alert(1)'), undefined);
  assert.equal(officialTradeUrl('https://www.pathofexile.com.evil.test/trade2/search'), undefined);
  assert.equal(officialTradeUrl(initialArchive.source), initialArchive.source);
});

test('ring round trip and edited values regenerate the official link including disabled rows', async () => {
  const { readFileSync } = await import('node:fs');
  const { decodeTradeInput, convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const { fallbackDictionary } = await import('./src/data/trade-dictionary.ts');
  const { regenerateTradeLink } = await import('./src/lib/trade-export.ts');
  const source = readFileSync(new URL('./fixtures/ring-link.txt', import.meta.url), 'utf8').trim();
  const decoded = await decodeTradeInput(source);
  const a = convertTradeQuery(decoded.data, source, decoded.league, fallbackDictionary).archive;
  a.groups[0].rows[0].min = '175';
  a.groups[1].min = '3';
  a.groups[3].rows[0].weight = '2.5';
  a.groups[0].rows[3].enabled = true;
  a.sections[0].rows.find((r) => r.text === 'Item Rarity').min = 'Rare';
  const saved = await regenerateTradeLink(a);
  const q = (await decodeTradeInput(saved.source)).data;
  assert.equal(saved.originalSource, source);
  assert.notEqual(saved.source, source);
  assert.equal(q.stats.length, 6);
  assert.equal(q.stats[0].filters[0].id, 'explicit.stat_1050105434');
  assert.equal(q.stats[0].filters[0].value.min, 175);
  assert.equal(q.stats[0].filters[3].disabled, false);
  assert.equal(q.stats[1].value.min, 3);
  assert.equal(q.stats[3].filters[0].value.weight, 2.5);
  assert.equal(q.filters.type_filters.filters.rarity.option, 'rare');
  assert.equal(q.filters.type_filters.filters.category.option, 'accessory.ring');
  assert.equal(q.status.option, 'securable');
  a.groups[0].rows.splice(1, 1);
  a.groups[0].rows[0].min = '';
  a.groups[3].rows[0].weight = '';
  const q2 = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q2.stats[0].filters.length, 11);
  assert.equal(q2.stats[0].filters[0].value, undefined);
  assert.equal(q2.stats[3].filters[0].value, undefined);
});

test('legacy imported archives recover IDs; manual unresolved text cannot produce misleading links', async () => {
  const { readFileSync } = await import('node:fs');
  const { regenerateTradeLink } = await import('./src/lib/trade-export.ts');
  const { decodeTradeInput, convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const { fallbackDictionary } = await import('./src/data/trade-dictionary.ts');
  const decoded = await decodeTradeInput(
    readFileSync(new URL('./fixtures/ring-link.txt', import.meta.url), 'utf8'),
  );
  const a = convertTradeQuery(
    decoded.data,
    decoded.source,
    decoded.league,
    fallbackDictionary,
  ).archive;
  a.groups.forEach((g) => {
    delete g.tradeRef;
    g.rows.forEach((r) => {
      delete r.statId;
      delete r.tradeRef;
    });
  });
  a.sections.forEach((s) => s.rows.forEach((r) => delete r.tradeRef));
  const migrated = await regenerateTradeLink(a);
  assert.equal(migrated.groups[0].rows[0].statId, 'explicit.stat_1050105434');
  a.groups[0].rows[0].text = 'This is not a real official stat';
  await assert.rejects(() => regenerateTradeLink(a), /未匹配/);
  const manual = {
    ...structuredClone(initialArchive),
    source: '',
    originalSource: '',
    importedQuery: undefined,
    groups: [
      {
        id: 'g',
        type: 'AND',
        min: '',
        max: '',
        enabled: true,
        rows: [
          {
            id: 'r',
            text: '# to maximum Mana',
            tag: 'none',
            min: '0',
            max: '200',
            weight: '',
            enabled: true,
          },
        ],
      },
    ],
  };
  manual.sections.forEach((s) =>
    s.rows.forEach((r) => {
      r.min = '';
      r.max = '';
    }),
  );
  const q = (await decodeTradeInput((await regenerateTradeLink(manual)).source)).data;
  assert.equal(q.stats[0].filters[0].value.min, 0);
  manual.groups[0].rows[0].min = 'bad';
  await assert.rejects(() => regenerateTradeLink(manual), /数字/);
});

test('stat options and unknown extra properties survive a supported edit', async () => {
  const { regenerateTradeLink } = await import('./src/lib/trade-export.ts');
  const { decodeTradeInput, convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const { fallbackDictionary } = await import('./src/data/trade-dictionary.ts');
  const input = {
    status: { option: 'online' },
    stats: [
      {
        type: 'and',
        filters: [{ id: 'explicit.stat_1050105434', value: { min: 1, option: 7 }, disabled: true }],
        value: { min: 0 },
      },
    ],
  };
  const a = convertTradeQuery(input, '', 'Forbidden Rites', fallbackDictionary).archive;
  a.groups[0].rows[0].min = '2';
  const q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q.stats[0].filters[0].value.option, 7);
  assert.equal(q.stats[0].filters[0].value.min, 2);
  assert.equal(q.status.option, 'online');
});

test('price currency survives numeric changes and Any seller status stays Any', async () => {
  const { regenerateTradeLink } = await import('./src/lib/trade-export.ts');
  const { decodeTradeInput, convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const a = convertTradeQuery(
    {
      status: { option: 'any' },
      stats: [],
      filters: { trade_filters: { filters: { price: { min: 10, max: 50, option: 'divine' } } } },
    },
    '',
    'Forbidden Rites',
  ).archive;
  a.sections
    .find((s) => s.name === 'TRADE FILTERS')
    .rows.find((r) => r.text === 'Buyout Price').min = '20';
  const q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q.status.option, 'any');
  assert.deepEqual(q.filters.trade_filters.filters.price, { min: 20, max: 50, option: 'divine' });
});

test('SKILL stats import, migrate legacy untagged rows and regenerate both enabled states', async () => {
  const { convertTradeQuery, decodeTradeInput } = await import('./src/lib/trade-import.ts');
  const { fallbackDictionary } = await import('./src/data/trade-dictionary.ts');
  const { regenerateTradeLink, repairLegacySkillTags } = await import('./src/lib/trade-export.ts');
  const q = {
    stats: [
      {
        type: 'and',
        filters: [
          { id: 'skill.cast_on_minion_death', value: { min: 10 } },
          { id: 'skill.cast_on_elemental_ailment', disabled: true },
        ],
      },
    ],
  };
  const a = convertTradeQuery(q, '', 'Forbidden Rites', fallbackDictionary).archive;
  assert.equal(a.groups[0].rows[0].tag, 'skill');
  a.groups[0].rows.forEach((r) => {
    r.tag = 'none';
    delete r.statId;
  });
  const restored = repairLegacySkillTags(a);
  assert.equal(restored.groups[0].rows[0].tag, 'skill');
  assert.equal(restored.groups[0].rows[0].statId, 'skill.cast_on_minion_death');
  const generated = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(generated.stats[0].filters[0].id, 'skill.cast_on_minion_death');
  assert.equal(generated.stats[0].filters[0].value.min, 10);
  assert.equal(generated.stats[0].filters[1].id, 'skill.cast_on_elemental_ailment');
  assert.equal(generated.stats[0].filters[1].disabled, true);
});

test('every category in uploaded official stats supports selection and link round trip', async () => {
  const { fallbackDictionary } = await import('./src/data/trade-dictionary.ts');
  const { statTags } = await import('./src/lib/archive-data.ts');
  const { convertTradeQuery, decodeTradeInput } = await import('./src/lib/trade-import.ts');
  const { regenerateTradeLink, resolveStatId, tagForId, statMatchesTag } =
    await import('./src/lib/trade-export.ts');
  const prefixes = [...new Set(Object.keys(fallbackDictionary).map((id) => id.split('.')[0]))];
  assert.deepEqual(
    prefixes.sort(),
    [
      'pseudo',
      'explicit',
      'implicit',
      'fractured',
      'crafted',
      'enchant',
      'rune',
      'desecrated',
      'sanctum',
      'skill',
    ].sort(),
  );
  for (const prefix of prefixes) {
    const id = Object.keys(fallbackDictionary).find((id) => id.startsWith(prefix + '.'));
    const imported = convertTradeQuery(
      { stats: [{ type: 'and', filters: [{ id, value: { min: 1 }, disabled: true }] }] },
      '',
      'Forbidden Rites',
      fallbackDictionary,
    ).archive;
    const row = imported.groups[0].rows[0];
    assert.ok(statTags.includes(row.tag));
    assert.equal(row.tag, tagForId(id));
    assert.equal(resolveStatId(row), id);
    const q = (await decodeTradeInput((await regenerateTradeLink(imported)).source)).data;
    assert.equal(q.stats[0].filters[0].id, id);
    assert.equal(q.stats[0].filters[0].disabled, true);
    if (prefix === 'explicit') {
      row.tag = 'explicit';
      assert.equal(resolveStatId(row), id);
      assert.equal(statMatchesTag(id, 'explicit'), true);
    }
    if (prefix === 'sanctum') {
      row.tag = 'none';
      const q2 = (await decodeTradeInput((await regenerateTradeLink(imported)).source)).data;
      assert.equal(q2.stats[0].filters[0].id, id);
    }
  }
});

test('combined item search bar retains separate official name/type and editable link values', async () => {
  const { readItemSearch, setItemSearchField } = await import('./src/lib/item-search.ts');
  const { convertTradeQuery, decodeTradeInput } = await import('./src/lib/trade-import.ts');
  const { regenerateTradeLink } = await import('./src/lib/trade-export.ts');
  const a = convertTradeQuery(
    { name: 'Against the Darkness', type: 'Time-Lost Diamond', stats: [] },
    '',
    'Forbidden Rites',
  ).archive;
  assert.equal(readItemSearch(a).display, 'Against the Darkness Time-Lost Diamond');
  setItemSearchField(a, 'Item Name', 'Changed Name');
  setItemSearchField(a, 'Item Type', 'Diamond');
  let q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q.name, 'Changed Name');
  assert.equal(q.type, 'Diamond');
  setItemSearchField(a, 'Item Name', '');
  setItemSearchField(a, 'Item Type', '');
  setItemSearchField(a, 'Search Text', 'Ring');
  assert.equal(readItemSearch(a).display, 'Ring');
  q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q.name, undefined);
  assert.equal(q.type, undefined);
  assert.equal(q.term, 'Ring');
  const blank = structuredClone(initialArchive);
  setItemSearchField(blank, 'Item Name', 'New');
  assert.equal(readItemSearch(blank).name, 'New');
});

test('all official dropdowns export exact option codes and import into the same fields', async () => {
  const { filterDefinitions } = await import('./src/data/filter-definitions.ts');
  const { convertTradeQuery } = await import('./src/lib/trade-import.ts');
  const { buildTradeQuery } = await import('./src/lib/trade-export.ts');
  for (const def of filterDefinitions.filter((f) => f.option && f.group !== 'status_filters'))
    for (const option of def.option.options) {
      const a = convertTradeQuery({ stats: [], filters: {} }, '', 'Forbidden Rites').archive;
      const r = a.sections.flatMap((s) => s.rows).find((r) => r.text === def.text);
      assert.ok(r, def.text);
      if (def.minMax) {
        r.option = option.id ?? '';
        r.min = '0';
        r.max = '5';
      } else r.min = option.text;
      const q = buildTradeQuery(a);
      const value = q.filters[def.group]?.filters[def.id];
      if (option.id === null && !def.minMax) {
        assert.equal(value, undefined, def.text);
        continue;
      }
      assert.equal(value.option, option.id ?? undefined, def.text + ' ' + option.text);
      if (def.minMax) {
        assert.equal(value.min, 0);
        assert.equal(value.max, 5);
      }
      const b = convertTradeQuery(q, '', 'Forbidden Rites').archive;
      const next = b.sections.flatMap((s) => s.rows).find((r) => r.text === def.text);
      assert.equal(
        def.minMax ? next.option : next.min,
        def.minMax ? (option.id ?? '') : option.text,
        def.text,
      );
    }
});
test('price currency-only filters, legacy currency migration, clearing, and account input', async () => {
  const { normaliseSections } = await import('./src/lib/archive-form.ts');
  const { convertTradeQuery, decodeTradeInput } = await import('./src/lib/trade-import.ts');
  const { regenerateTradeLink } = await import('./src/lib/trade-export.ts');
  const a = convertTradeQuery(
    {
      stats: [],
      filters: {
        trade_filters: {
          filters: { price: { option: 'divine' }, account: { input: 'SomeAccount' } },
        },
      },
    },
    '',
    'Forbidden Rites',
  ).archive;
  const rows = a.sections.find((s) => s.name === 'TRADE FILTERS').rows;
  const price = rows.find((r) => r.text === 'Buyout Price');
  assert.equal(price.min, '');
  assert.equal(price.option, 'divine');
  assert.equal(
    rows.some((r) => r.text === 'Price Currency'),
    false,
  );
  rows.find((r) => r.text === 'Seller Account').min = 'NewAccount';
  let q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.deepEqual(q.filters.trade_filters.filters.price, { option: 'divine' });
  assert.deepEqual(q.filters.trade_filters.filters.account, { input: 'NewAccount' });
  price.option = '';
  q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q.filters.trade_filters.filters.price, undefined);
  price.min = '2';
  price.max = '8';
  q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.deepEqual(q.filters.trade_filters.filters.price, { min: 2, max: 8 });
  delete price.option;
  delete price.tradeRef;
  rows.push({ ...price, id: 'legacy-currency', text: 'Price Currency', min: 'Chaos Orb', max: '' });
  a.sections = normaliseSections(a.sections);
  assert.equal(
    a.sections.flatMap((s) => s.rows).find((r) => r.text === 'Buyout Price').option,
    'chaos',
  );
});

test('single search input preserves unedited imports, replaces all previous name/type fields when edited', async () => {
  const { setItemSearchText, readItemSearch } = await import('./src/lib/item-search.ts');
  const { convertTradeQuery, decodeTradeInput } = await import('./src/lib/trade-import.ts');
  const { regenerateTradeLink } = await import('./src/lib/trade-export.ts');
  const a = convertTradeQuery(
    { name: 'Against the Darkness', type: 'Time-Lost Diamond', stats: [] },
    '',
    'Forbidden Rites',
  ).archive;
  setItemSearchText(a, readItemSearch(a).display);
  let q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q.name, 'Against the Darkness');
  setItemSearchText(a, 'Silver Charm');
  q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q.term, 'Silver Charm');
  assert.equal(q.name, undefined);
  assert.equal(q.type, undefined);
  setItemSearchText(a, '');
  q = (await decodeTradeInput((await regenerateTradeLink(a)).source)).data;
  assert.equal(q.term, undefined);
  assert.equal(q.name, undefined);
});
test('local delete removes just the target and saved manual order survives rereading', async () => {
  const { orderedArchives, movedArchiveIds } = await import('./src/lib/archive-order.ts');
  const { readLocalArchives, saveLocalArchives, deleteLocalArchive, LOCAL_ARCHIVES_KEY } =
    await import('./src/lib/local-archives.ts');
  const map = new Map();
  const prior = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
  try {
    const a = { ...structuredClone(initialArchive), id: 'a', title: 'A', updatedAt: 10 },
      b = { ...a, id: 'b', title: 'B', updatedAt: 20 };
    saveLocalArchives([a, b]);
    const ids = movedArchiveIds(readLocalArchives(), 'a', -1);
    assert.deepEqual(ids, ['a', 'b']);
    saveLocalArchives(readLocalArchives().map((x) => ({ ...x, sortOrder: ids.indexOf(x.id) })));
    assert.deepEqual(
      orderedArchives(readLocalArchives()).map((x) => x.id),
      ['a', 'b'],
    );
    deleteLocalArchive('a');
    assert.deepEqual(
      readLocalArchives().map((x) => x.id),
      ['b'],
    );
    map.set(LOCAL_ARCHIVES_KEY, 'bad json');
    assert.throws(() => deleteLocalArchive('b'));
    assert.equal(map.get(LOCAL_ARCHIVES_KEY), 'bad json');
  } finally {
    if (prior === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prior;
  }
});
test('public management enforces auth and origin, validates order, renames without losing filters, deletes exact id', async () => {
  const rows = new Map(
    ['a', 'b', 'c'].map((id, i) => [
      id,
      { ...structuredClone(initialArchive), id, title: id, category: i === 2 ? '武器' : '碑牌' },
    ]),
  );
  const db = {
    prepare(sql) {
      return {
        sql,
        v: [],
        bind(...v) {
          this.v = v;
          return this;
        },
        async first() {
          if (sql.startsWith('SELECT token')) return { token: 'ok' };
          const a = rows.get(this.v[0]);
          return a ? { data: JSON.stringify(a) } : null;
        },
        async all() {
          return {
            results: [...rows.values()].map((a) => ({ data: JSON.stringify(a), updated_at: 0 })),
          };
        },
        async run() {
          if (sql.startsWith('DELETE FROM archives')) rows.delete(this.v[0]);
          else if (sql.startsWith('UPDATE archives SET title=')) {
            rows.get(this.v[3]).title = this.v[0];
          } else if (sql.startsWith('UPDATE archives SET data=')) {
            rows.get(this.v[1]).sortOrder = this.v[0];
          } else throw Error(sql);
          return {};
        },
      };
    },
    async batch(statements) {
      for (const s of statements) await s.run();
    },
  };
  const cookie = 'market_session=' + 'a'.repeat(64);
  const call = (path, method, body, headers = { origin, cookie }) =>
    worker.fetch(
      new Request(origin + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      }),
      { ...env, DB: db },
    );
  for (const method of ['PATCH', 'DELETE'])
    assert.equal(
      (await call('/market/api/archives', method, { id: 'a', title: 'Changed' }, { origin }))
        .status,
      403,
    );
  assert.equal(
    (
      await call(
        '/market/api/archives/order',
        'POST',
        { category: '碑牌', ids: ['b', 'a'] },
        { origin },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        '/market/api/archives',
        'DELETE',
        { id: 'a' },
        { origin: 'https://evil.example', cookie },
      )
    ).status,
    403,
  );
  assert.equal(
    (await call('/market/api/archives/order', 'POST', { category: '碑牌', ids: ['a', 'a'] }))
      .status,
    400,
  );
  assert.equal(
    (await call('/market/api/archives/order', 'POST', { category: '碑牌', ids: ['b', 'c'] }))
      .status,
    409,
  );
  assert.equal(
    (await call('/market/api/archives/order', 'POST', { category: '碑牌', ids: ['b', 'a'] }))
      .status,
    200,
  );
  assert.equal(rows.get('b').sortOrder, 0);
  assert.equal(rows.get('a').sortOrder, 1);
  const oldGroups = JSON.stringify(rows.get('a').groups);
  assert.equal(
    (await call('/market/api/archives', 'PATCH', { id: 'a', title: 'Renamed' })).status,
    200,
  );
  assert.equal(rows.get('a').title, 'Renamed');
  assert.equal(JSON.stringify(rows.get('a').groups), oldGroups);
  assert.equal(rows.get('a').sortOrder, 1);
  assert.equal((await call('/market/api/archives', 'PATCH', { id: 'a', title: '' })).status, 400);
  assert.equal((await call('/market/api/archives', 'DELETE', { id: 'a' })).status, 200);
  assert.deepEqual([...rows.keys()], ['b', 'c']);
});

test('directory groups and bulk movement operate transactionally on SQLite with authorization and version checks', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { defaultDirectoryGroups, archiveGroup } = await import('./src/lib/directory-groups.ts');
  const sql = new DatabaseSync(':memory:');
  sql.exec(
    'CREATE TABLE archives(id TEXT PRIMARY KEY,title TEXT,data TEXT,updated_at INTEGER);CREATE TABLE sessions(token TEXT PRIMARY KEY,expires INTEGER);',
  );
  const token = 'b'.repeat(64);
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('');
  sql.prepare('INSERT INTO sessions VALUES(?,?)').run(hash, Date.now() + 100000);
  const records = ['one', 'two'].map((id) => ({
    ...structuredClone(initialArchive),
    id,
    title: id,
    sortOrder: 4,
  }));
  for (const a of records)
    sql.prepare('INSERT INTO archives VALUES(?,?,?,?)').run(a.id, a.title, JSON.stringify(a), 1);
  const DB = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
        async first() {
          return stmt.get(...this.values) ?? null;
        },
        async all() {
          return { results: stmt.all(...this.values) };
        },
        async run() {
          return stmt.run(...this.values);
        },
      };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        sql.exec('COMMIT');
        return results;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  const call = (path, method = 'GET', body, authenticated = true) =>
    worker.fetch(
      new Request(origin + path, {
        method,
        headers: {
          origin,
          ...(authenticated ? { cookie: 'market_session=' + token } : {}),
          'Content-Type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { ...env, DB },
    );
  try {
    let response = await call('/market/api/directory-groups');
    assert.equal(response.status, 200);
    const config = await response.json();
    assert.deepEqual(config.groups, defaultDirectoryGroups);
    const groups = [{ id: 'custom', name: '刷图专用' }, ...config.groups];
    assert.equal(
      (await call('/market/api/directory-groups', 'PUT', { groups, revision: 0 }, false)).status,
      403,
    );
    assert.equal(
      (await call('/market/api/directory-groups', 'PUT', { groups, revision: 0 })).status,
      200,
    );
    assert.equal(
      (await call('/market/api/directory-groups', 'PUT', { groups, revision: 0 })).status,
      409,
    );
    assert.equal(
      (
        await call(
          '/market/api/archives/move',
          'POST',
          { ids: ['one', 'two'], groupId: 'custom' },
          false,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await call('/market/api/archives/move', 'POST', {
          ids: ['one', 'missing'],
          groupId: 'custom',
        })
      ).status,
      409,
    );
    assert.equal(
      (await call('/market/api/archives/move', 'POST', { ids: ['one', 'two'], groupId: 'custom' }))
        .status,
      200,
    );
    const read = () =>
      sql
        .prepare('SELECT data FROM archives ORDER BY id')
        .all()
        .map((r) => JSON.parse(r.data));
    for (const a of read()) {
      assert.equal(a.directoryGroup, 'custom');
      assert.equal(a.sortOrder, undefined);
      assert.deepEqual(a.groups, initialArchive.groups);
    }
    assert.equal(
      (await call('/market/api/archives/order', 'POST', { ids: ['two', 'one'], groupId: 'custom' }))
        .status,
      200,
    );
    assert.equal(read()[1].sortOrder, 0);
    const renamed = groups.map((g) => (g.id === 'custom' ? { ...g, name: '新名字' } : g));
    assert.equal(
      (await call('/market/api/directory-groups', 'PUT', { groups: renamed, revision: 1 })).status,
      200,
    );
    assert.equal(archiveGroup(read()[0], renamed), 'custom');
    assert.equal(
      (
        await call('/market/api/directory-groups', 'PUT', {
          groups: renamed.filter((g) => g.id !== '其他'),
          revision: 2,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call('/market/api/directory-groups', 'PUT', {
          groups: defaultDirectoryGroups,
          revision: 2,
        })
      ).status,
      200,
    );
    assert.equal(read().length, 2);
    for (const a of read()) assert.equal(archiveGroup(a, defaultDirectoryGroups), '其他');
    const saved = (await (await call('/market/api/archives')).json()).archives;
    assert.equal(saved.length, 2);
    assert.equal(saved[0].directoryGroup, 'custom');
  } finally {
    sql.close();
  }
});
test('local custom groups preserve stable membership across renames and safely fall back after deletion', async () => {
  const {
    defaultDirectoryGroups,
    archiveGroup,
    readDirectoryGroups,
    saveDirectoryGroups,
    directoryGroupsSchema,
  } = await import('./src/lib/directory-groups.ts');
  const old = globalThis.localStorage;
  const data = new Map();
  globalThis.localStorage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  try {
    let groups = saveDirectoryGroups([{ id: 'custom', name: 'Custom' }, ...defaultDirectoryGroups]);
    assert.deepEqual(readDirectoryGroups(), groups);
    const a = { ...initialArchive, directoryGroup: 'custom' };
    groups = saveDirectoryGroups(
      groups.map((g) => (g.id === 'custom' ? { ...g, name: 'Renamed' } : g)),
    );
    assert.equal(archiveGroup(a, groups), 'custom');
    groups = saveDirectoryGroups(groups.filter((g) => g.id !== 'custom'));
    assert.equal(archiveGroup(a, groups), '其他');
    assert.equal(
      directoryGroupsSchema.safeParse([...groups, { id: 'x', name: '其他' }]).success,
      false,
    );
  } finally {
    if (old === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = old;
  }
});

test('legacy /market/api/atlas-* compatibility forwards reads and writes via ATLAS_SERVICE with strict cookie filtering', async () => {
  const calls = [];
  const boundEnv = {
    ...env,
    ATLAS_SERVICE: {
      async fetch(req) {
        calls.push({
          url: req.url,
          method: req.method,
          cookie: req.headers.get('cookie'),
          auth: req.headers.get('authorization'),
          body: ['GET', 'HEAD'].includes(req.method) ? null : await req.text(),
        });
        return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
      },
    },
  };
  const readRes = await worker.fetch(
    new Request(origin + '/market/api/atlas-archives?scope=public', {
      headers: {
        cookie: 'market_session=' + 'a'.repeat(64) + '; atlas_session=' + 'b'.repeat(64),
        authorization: 'Bearer leak',
      },
    }),
    boundEnv,
  );
  assert.equal(readRes.status, 200);
  assert.equal(readRes.headers.get('deprecation'), 'true');
  assert.equal(calls[0].url, origin + '/atlas/api/atlas-archives?scope=public');
  assert.equal(calls[0].cookie, 'atlas_session=' + 'b'.repeat(64));
  assert.equal(calls[0].auth, null);

  // Without service binding, GET safely 308s to same-origin /atlas/api/*
  const fallbackRead = await request('/market/api/atlas-directory-groups');
  assert.equal(fallbackRead.status, 308);
  assert.equal(fallbackRead.headers.get('location'), '/atlas/api/atlas-directory-groups');

  // Cross-origin write rejected before forwarding
  const crossOriginWrite = await worker.fetch(
    new Request(origin + '/market/api/atlas-archives', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: '{}',
    }),
    boundEnv,
  );
  assert.equal(crossOriginWrite.status, 403);

  // Same-origin write forwards transparently (preserves POST + JSON body + only atlas_session, NO 308 needed)
  const payload = JSON.stringify({ ids: ['a'] });
  const sameOriginWrite = await worker.fetch(
    new Request(origin + '/market/api/atlas-archives/order', {
      method: 'POST',
      headers: {
        origin,
        'Content-Type': 'application/json',
        cookie: 'market_session=' + 'a'.repeat(64) + '; atlas_session=' + 'b'.repeat(64),
      },
      body: payload,
    }),
    boundEnv,
  );
  assert.equal(sameOriginWrite.status, 200);
  assert.equal(calls[1].url, origin + '/atlas/api/atlas-archives/order');
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].body, payload);
  assert.equal(calls[1].cookie, 'atlas_session=' + 'b'.repeat(64));

  // Unknown subpaths under /market/api/* are rejected with 404 JSON
  assert.equal((await request('/market/api/atlas-unknown')).status, 404);
});

test('legacy home /market/api/navigation*, /guestbook*, /login?next=/admin and /logout?next=/admin bridge cleanly via HOME_SERVICE', async () => {
  const calls = [];
  const boundEnv = {
    ...env,
    HOME_SERVICE: {
      async fetch(req) {
        calls.push({
          url: req.url,
          method: req.method,
          cookie: req.headers.get('cookie'),
          body: ['GET', 'HEAD'].includes(req.method) ? null : await req.text(),
        });
        return Response.json({ proxied: true }, { headers: { 'Cache-Control': 'no-store' } });
      },
    },
  };

  // Legacy /market/navigation-admin canonicalizes to /admin
  const legacyAdmin = await worker.fetch(new Request(origin + '/market/navigation-admin'), boundEnv);
  assert.equal(legacyAdmin.status, 303);
  assert.equal(legacyAdmin.headers.get('location'), '/admin');

  // Navigation catalog GET strips market_session and forwards to /api/navigation/catalog
  const cat = await worker.fetch(
    new Request(origin + '/market/api/navigation/catalog', {
      headers: { cookie: 'market_session=' + 'a'.repeat(64) + '; poe2_admin_session=' + 'c'.repeat(64) },
    }),
    boundEnv,
  );
  assert.equal(cat.status, 200);
  assert.equal(calls[0].url, origin + '/api/navigation/catalog');
  assert.equal(calls[0].cookie, 'poe2_admin_session=' + 'c'.repeat(64));

  // Guestbook POST forwards transparently with body intact (no 308), rejecting cross-origin writes
  const badGb = await worker.fetch(
    new Request(origin + '/market/api/guestbook', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: '{"content":"hi"}',
    }),
    boundEnv,
  );
  assert.equal(badGb.status, 403);

  const okGb = await worker.fetch(
    new Request(origin + '/market/api/guestbook', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', cookie: 'market_session=' + 'a'.repeat(64) },
      body: '{"content":"hi"}',
    }),
    boundEnv,
  );
  assert.equal(okGb.status, 200);
  assert.equal(calls[1].url, origin + '/api/guestbook');
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].body, '{"content":"hi"}');
  assert.equal(calls[1].cookie, null);

  // POST /market/login with next=/admin forwards directly to HOME_SERVICE /login (no 308!), while market login stays local
  const homeLogin = await worker.fetch(
    new Request(origin + '/market/login', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'password=secret&next=%2Fadmin',
    }),
    boundEnv,
  );
  assert.equal(homeLogin.status, 200);
  assert.equal(calls[2].url, origin + '/login');
  assert.equal(calls[2].body, 'password=secret&next=%2Fadmin');

  // POST /market/logout?next=/admin forwards to HOME_SERVICE /logout?next=/admin with only poe2_admin_session
  const homeLogout = await worker.fetch(
    new Request(origin + '/market/logout?next=/admin', {
      method: 'POST',
      headers: {
        origin,
        cookie: 'market_session=' + 'a'.repeat(64) + '; poe2_admin_session=' + 'c'.repeat(64),
      },
    }),
    boundEnv,
  );
  assert.equal(homeLogout.status, 200);
  assert.equal(calls[3].url, origin + '/logout?next=/admin');
  assert.equal(calls[3].cookie, 'poe2_admin_session=' + 'c'.repeat(64));

  // Normal market login still handled locally by poe2-market
  count = 0;
  const marketLogin = await worker.fetch(
    new Request(origin + '/market/login', {
      method: 'POST',
      headers: {
        origin,
        'cf-connecting-ip': '203.0.113.10',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'password=test-only-secret&next=%2Fmarket%2F',
    }),
    boundEnv,
  );
  assert.equal(marketLogin.status, 303);
  assert.equal(marketLogin.headers.get('location'), '/market/');
});

test('preview environment adds noindex headers and wrangler.json isolates preview worker, routes, services and D1', async () => {
  const previewRes = await worker.fetch(new Request('https://preview.poe2.page/market/api/archives'), {
    ...env,
    APP_ENV: 'preview',
  });
  assert.equal(previewRes.status, 200);
  assert.equal(previewRes.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(previewRes.headers.get('x-poe2-environment'), 'preview');

  const { readFileSync: readWrangler } = await import('node:fs');
  const cfg = JSON.parse(readWrangler(new URL('./wrangler.json', import.meta.url), 'utf8'));
  assert.equal(cfg.preview_urls, false);
  assert.ok(cfg.env?.preview, 'env.preview must exist');
  assert.notEqual(cfg.env.preview.name, cfg.name);
  assert.equal(cfg.env.preview.vars.APP_ENV, 'preview');
  assert.notEqual(cfg.env.preview.d1_databases[0].database_name, cfg.d1_databases[0].database_name);
  assert.notEqual(cfg.env.preview.d1_databases[0].database_id, cfg.d1_databases[0].database_id);
  assert.equal(cfg.services.length, 2);
  assert.equal(cfg.env.preview.services.length, 2);
  for (let i = 0; i < cfg.services.length; i++) {
    assert.notEqual(cfg.env.preview.services[i].service, cfg.services[i].service);
  }
  assert.ok(cfg.env.preview.routes.every((r) => r.pattern.startsWith('preview.poe2.page/')));
});

test('route patterns match query strings on bare /market and worker rejects similar-prefix illegal paths', async () => {
  const bareQuery = await request('/market?source=bookmark&x=1');
  assert.equal(bareQuery.status, 308);
  assert.equal(bareQuery.headers.get('location'), origin + '/market/?source=bookmark&x=1');

  const cssQuery = await request('/market/login.css?v=2');
  assert.equal(cssQuery.status, 200);
  assert.equal(await cssQuery.text(), '/login.css');

  for (const illegal of ['/marketplace', '/market-extra', '/market2', '/market.html']) {
    assert.equal((await request(illegal)).status, 404, illegal);
    assert.equal((await request(illegal + '?a=1')).status, 404, illegal + '?a=1');
  }

  const { readFileSync: readWrangler } = await import('node:fs');
  const cfg = JSON.parse(readWrangler(new URL('./wrangler.json', import.meta.url), 'utf8'));
  for (const list of [cfg.routes, cfg.env.preview.routes]) {
    assert.ok(list.length > 0);
    for (const r of list) {
      assert.ok(r.pattern.endsWith('*'), `route must end with * to match query strings: ${r.pattern}`);
      assert.ok(!r.pattern.includes('?'), `route must not contain ?: ${r.pattern}`);
    }
  }
});

test('MIGRATION_READ_ONLY blocks market writes with 503 while keeping reads open during cutover', async () => {
  const roEnv = { ...env, MIGRATION_READ_ONLY: '1' };
  const getRes = await worker.fetch(new Request(origin + '/market/api/archives'), roEnv);
  assert.equal(getRes.status, 200);
  const postRes = await worker.fetch(
    new Request(origin + '/market/api/archives', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(initialArchive),
    }),
    roEnv,
  );
  assert.equal(postRes.status, 503);
  assert.equal(postRes.headers.get('x-poe2-tools-write-frozen'), '1');
  assert.equal((await postRes.json()).code, 'MIGRATION_READ_ONLY');
});

test('legacy atlas /market/login?next=/atlas/ and /market/logout?next=/atlas/ bridge via ATLAS_SERVICE', async () => {
  const calls = [];
  const boundEnv = {
    ...env,
    ATLAS_SERVICE: {
      async fetch(req) {
        calls.push({
          url: req.url,
          method: req.method,
          cookie: req.headers.get('cookie'),
          body: ['GET', 'HEAD'].includes(req.method) ? null : await req.text(),
        });
        return new Response('ok', { status: 200 });
      },
    },
  };
  const g = await worker.fetch(new Request(origin + '/market/login?next=/atlas/'), boundEnv);
  assert.equal(g.status, 200);
  assert.equal(calls[0].url, origin + '/atlas/login?next=/atlas/');

  const p = await worker.fetch(
    new Request(origin + '/market/login', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'password=secret&next=%2Fmarket%2Fatlas%2F',
    }),
    boundEnv,
  );
  assert.equal(p.status, 200);
  assert.equal(calls[1].url, origin + '/atlas/login');
  assert.equal(calls[1].body, 'password=secret&next=%2Fmarket%2Fatlas%2F');

  const lo = await worker.fetch(
    new Request(origin + '/market/logout?next=/atlas/', {
      method: 'POST',
      headers: {
        origin,
        cookie: 'market_session=' + 'a'.repeat(64) + '; atlas_session=' + 'b'.repeat(64),
      },
    }),
    boundEnv,
  );
  assert.equal(lo.status, 200);
  assert.equal(calls[2].url, origin + '/atlas/logout?next=/atlas/');
  assert.equal(calls[2].cookie, 'atlas_session=' + 'b'.repeat(64));
});
