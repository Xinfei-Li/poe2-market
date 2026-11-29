import { filterDefinition } from '../data/filter-definitions.ts';
import { fallbackDictionary as dictionary } from '../data/trade-dictionary.ts';
import type { Archive, Row } from './archive-data.ts';
import { archiveSchema } from './archive-data.ts';
import { labels, normaliseSections, options } from './archive-form.ts';
import { convertTradeQuery, decodeTradeInput } from './trade-import.ts';
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const read = (s?: string): any => (s ? JSON.parse(s) : {});
export const tagForId = (id: string) =>
  id.startsWith('rune.') ? 'augment' : id.startsWith('explicit.') ? 'none' : id.split('.')[0];
export const statMatchesTag = (id: string, tag: string) =>
  tagForId(id) === (tag === 'explicit' ? 'none' : tag);
const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const skillNames = new Map<string, string[]>();
const explicitNames = new Set<string>();
for (const [id, text] of Object.entries(dictionary)) {
  const key = norm(text);
  if (id.startsWith('skill.') || id.startsWith('sanctum.'))
    skillNames.set(key, [...(skillNames.get(key) || []), id]);
  if (id.startsWith('explicit.')) explicitNames.add(key);
}
export function repairLegacySkillTags(input: Archive): Archive {
  const a = clone(input);
  for (const g of a.groups)
    for (const r of g.rows) {
      if (r.tag && r.tag !== 'none') continue;
      const matches = skillNames.get(norm(r.text)) || [];
      const explicitMatches = explicitNames.has(norm(r.text));
      if (matches.length === 1 && !explicitMatches) {
        r.tag = tagForId(matches[0]) as Row['tag'];
        r.statId = matches[0];
      }
    }
  return a;
}
export function resolveStatId(row: Row): string {
  const tag = row.tag || 'none';
  if (
    row.statId &&
    statMatchesTag(row.statId, tag) &&
    norm(dictionary[row.statId] || row.statId) === norm(row.text)
  )
    return row.statId;
  const matches = Object.entries(dictionary).filter(
    ([id, text]) => statMatchesTag(id, tag) && norm(text) === norm(row.text),
  );
  if (matches.length === 1) return matches[0][0];
  throw Error(
    `词条「${row.text || '空白词条'}」${matches.length ? '存在多个编号' : '未匹配官方编号'}，请从建议列表选择。`,
  );
}
function number(v: string, label: string) {
  if (!v.trim()) return undefined;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim()) || !Number.isFinite(Number(v)))
    throw Error(`${label}必须是数字。`);
  return Number(v);
}
function range(min: string, max: string, label: string) {
  const a = number(min, label + '最小值'),
    b = number(max, label + '最大值');
  if (a !== undefined && b !== undefined && a > b) throw Error(`${label}的最小值大于最大值。`);
  return { ...(a === undefined ? {} : { min: a }), ...(b === undefined ? {} : { max: b }) };
}
const defaultGroups: Record<string, string> = {
  'TYPE FILTERS': 'type_filters',
  'EQUIPMENT FILTERS': 'equipment_filters',
  REQUIREMENTS: 'req_filters',
  MISCELLANEOUS: 'misc_filters',
  'TRADE FILTERS': 'trade_filters',
  'ENDGAME FILTERS': 'map_filters',
};
const optionFields = new Set([
  'Item Category',
  'Item Rarity',
  'Seller Account',
  'Collapse Listings by Account',
  'Listed',
  'Sale Type',
  'Identified',
  'Corrupted',
  'Mirrored',
  'Fractured',
  'Crafted',
  'Desecrated',
]);
const topFields: Record<string, string> = {
  'Seller Status': 'status',
  'Item Name': 'name',
  'Item Type': 'type',
  'Search Text': 'term',
};
function reverseOption(text: string, v: string) {
  const mapped = Object.entries(options[text] || {}).find(([, name]) => norm(name) === norm(v));
  if (mapped) return mapped[0];
  if (
    [
      'Identified',
      'Corrupted',
      'Mirrored',
      'Fractured',
      'Crafted',
      'Desecrated',
      'Collapse Listings by Account',
    ].includes(text)
  ) {
    if (['yes', 'true'].includes(norm(v))) return 'true';
    if (['no', 'false'].includes(norm(v))) return 'false';
  }
  if (/^[a-z0-9_.-]+$/.test(v)) return v;
  throw Error(`「${text}」的选项「${v}」无法转换，请使用官方选项代码或重新从链接导入。`);
}
export async function hydrateTradeMetadata(input: Archive): Promise<Archive> {
  const a = repairLegacySkillTags(input);
  a.sections = normaliseSections(a.sections);
  let data: any;
  if (a.importedQuery) data = read(a.importedQuery);
  else if (a.source.includes('/H4sI')) {
    try {
      data = (await decodeTradeInput(a.source)).data;
    } catch {}
  }
  if (!data) return a;
  const sourceQuery = data.query ?? data;
  if (
    sourceQuery.filters &&
    Object.values(sourceQuery.filters).some(
      (g: any) =>
        !g ||
        typeof g !== 'object' ||
        !g.filters ||
        typeof g.filters !== 'object' ||
        Array.isArray(g.filters),
    )
  )
    throw Error('原始搜索存在无法转换的基础筛选，不能保证完整生成链接。');
  const restored = convertTradeQuery(data, a.source, a.league, dictionary).archive;
  const q = data.query ?? data;
  if ((q.stats || []).some((g: any) => !['and', 'or', 'not', 'count', 'weight'].includes(g.type)))
    throw Error('原始搜索含尚不支持的分组逻辑，不能保证完整生成链接。');
  a.groups.forEach((g, i) => {
    const old = restored.groups[i];
    if (old && old.type === g.type && !g.tradeRef) g.tradeRef = old.tradeRef;
    g.rows.forEach((r, j) => {
      if (r.statId) return;
      const same = (v: Row) =>
        norm(v.text) === norm(r.text) && (v.tag || 'none') === (r.tag || 'none');
      const candidates = (old?.rows || []).filter(same);
      const match =
        old?.rows[j] && same(old.rows[j])
          ? old.rows[j]
          : candidates.length === 1
            ? candidates[0]
            : undefined;
      if (match) {
        r.statId = match.statId;
        r.tradeRef = match.tradeRef;
      }
    });
  });
  a.sections.forEach((s) =>
    s.rows.forEach((r) => {
      if (r.tradeRef) return;
      const match = restored.sections
        .find((x) => x.name === s.name)
        ?.rows.find((x) => x.text === r.text);
      if (match?.tradeRef) r.tradeRef = match.tradeRef;
    }),
  );
  if (!a.importedQuery) a.importedQuery = JSON.stringify(data);
  return a;
}
export function buildTradeQuery(a: Archive): any {
  const original = read(a.importedQuery);
  const q = clone(original.query ?? original);
  q.stats = a.groups.map((g, gi) => {
    const group = read(g.tradeRef);
    const oldValue = { ...group.value };
    delete oldValue.min;
    delete oldValue.max;
    const type = ({ AND: 'and', NOT: 'not', COUNT: 'count', 'WEIGHTED SUM': 'weight' } as const)[
      g.type
    ];
    const value = { ...oldValue, ...range(g.min, g.max, `第${gi + 1}组`) };
    if (
      type === 'count' &&
      Object.values(value).some((v) => typeof v === 'number' && (!Number.isInteger(v) || v < 0))
    )
      throw Error('COUNT 的匹配数量必须是非负整数。');
    const filters = g.rows.map((r, ri) => {
      const id = resolveStatId(r);
      r.statId = id;
      const previous = read(r.tradeRef);
      const base = previous.id === id ? previous : {};
      const value = { ...base.value };
      delete value.min;
      delete value.max;
      delete value.weight;
      Object.assign(value, range(r.min, r.max, `第${gi + 1}组第${ri + 1}条`));
      if (g.type === 'WEIGHTED SUM') {
        const weight = number(r.weight, '权重');
        if (weight !== undefined) value.weight = weight;
      }
      const filter = { ...base, id, disabled: !r.enabled };
      delete filter.weight;
      if (Object.keys(value).length) filter.value = value;
      else delete filter.value;
      return filter;
    });
    const result = { ...group, type, disabled: !g.enabled, filters };
    if (Object.keys(value).length) result.value = value;
    else delete result.value;
    return result;
  });
  // Rebuild visible filters, so deleting/clearing a value also removes it from the link.
  q.filters = {};
  for (const key of ['name', 'type', 'term', 'status']) delete q[key];
  for (const section of a.sections)
    for (const r of section.rows) {
      const ref = read(r.tradeRef);
      const def = filterDefinition(r.text);
      const isPrice = r.text === 'Buyout Price';
      const isEmpty = !r.min.trim() && !r.max.trim() && !(isPrice && r.option);
      if (isEmpty) continue;
      if (
        r.text !== 'Seller Status' &&
        def?.option &&
        !def.minMax &&
        def.option.options.some((o) => o.id === null && norm(o.text) === norm(r.min))
      )
        continue;
      const key =
        topFields[r.text] ??
        def?.id ??
        ref.key ??
        Object.keys(labels).find((k) => labels[k] === r.text);
      if (!key) throw Error(`基础条件「${r.text}」缺少官方字段代码，无法生成完整链接。`);
      const top = ref.top || !!topFields[r.text];
      const raw = ref.raw;
      let v: any;
      if (
        top ||
        def?.input ||
        (def?.option && !def.minMax) ||
        optionFields.has(r.text) ||
        (!def?.minMax &&
          (raw?.option !== undefined || raw?.input !== undefined) &&
          raw?.min === undefined &&
          raw?.max === undefined)
      ) {
        if (r.max.trim()) throw Error(`选项「${r.text}」不能填写最大值。`);
        if (ref.displayMin === r.min && raw !== undefined) v = clone(raw);
        else {
          const textValue = ['Item Name', 'Item Type', 'Search Text', 'Seller Account'].includes(
            r.text,
          )
            ? r.min
            : reverseOption(r.text, r.min);
          if (top && key !== 'status' && (typeof raw === 'string' || raw === undefined))
            v = textValue;
          else
            v = {
              ...(raw && typeof raw === 'object' ? raw : {}),
              [def?.input || raw?.input !== undefined ? 'input' : 'option']: textValue,
            };
        }
      } else {
        v = { ...(raw && typeof raw === 'object' ? raw : {}) };
        delete v.min;
        delete v.max;
        Object.assign(v, range(r.min, r.max, r.text));
        if (isPrice && r.option !== undefined) {
          delete v.option;
          if (r.option) v.option = r.option;
        }
      }
      if (top) {
        if (!r.enabled) throw Error(`「${r.text}」不支持独立禁用，请清空该字段。`);
        q[key] = v;
        continue;
      }
      const groupKey = def?.group ?? ref.group ?? defaultGroups[section.name];
      if (!groupKey) throw Error(`分组「${section.name}」缺少官方代码。`);
      const disabled = !r.enabled;
      if (q.filters[groupKey] && q.filters[groupKey].disabled !== disabled)
        throw Error(`基础筛选组 ${groupKey} 的启用状态不一致。`);
      q.filters[groupKey] ??= { ...ref.groupRaw, disabled, filters: {} };
      q.filters[groupKey].filters[key] = v;
    }
  q.status ??= { option: 'securable' };
  return q;
}
export async function regenerateTradeLink(input: Archive): Promise<Archive> {
  const a = await hydrateTradeMetadata(input);
  const q = buildTradeQuery(a);
  const league = a.league.replace(/^PoE2\s*[·:—-]\s*/i, '').trim();
  if (!league || league.includes('/')) throw Error('请填写有效赛季名称，例如 Forbidden Rites。');
  const text = JSON.stringify(q);
  if (text.length > 150000) throw Error('搜索条件过多，无法生成链接。');
  const compressed = await new Response(
    new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')),
  ).arrayBuffer();
  let binary = '';
  for (const b of new Uint8Array(compressed)) binary += String.fromCharCode(b);
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return archiveSchema.parse({
    ...a,
    originalSource: a.originalSource || input.source || '',
    source: `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}/${encoded}`,
    linkError: undefined,
  });
}
