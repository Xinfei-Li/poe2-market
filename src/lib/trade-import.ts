import { filterDefinitions } from '../data/filter-definitions.ts';
import type { Archive, Group, Row } from './archive-data.ts';
import { archiveSchema, statTags } from './archive-data.ts';
import { normaliseSections } from './archive-form.ts';
export type Dictionary = Record<string, string>;
const object = (v: any) => v !== null && typeof v === 'object' && !Array.isArray(v);
const val = (v: any): string =>
  v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
const uid = () => crypto.randomUUID();
export async function decodeTradeInput(input: string) {
  const text = input.trim();
  if (text.length > 150000) throw Error('链接或 JSON 过长，请缩小搜索条件。');
  if (text.startsWith('{')) {
    try {
      return { data: JSON.parse(text), source: '', league: '' };
    } catch {
      throw Error('JSON 格式不正确。');
    }
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw Error('请粘贴完整的 PoE2 市集链接或搜索 JSON。');
  }
  if (
    url.protocol !== 'https:' ||
    !['www.pathofexile.com', 'pathofexile.com'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.port
  )
    throw Error('仅支持 pathofexile.com 的 HTTPS 市集链接。');
  const match = url.pathname.match(/^\/trade2\/search\/poe2\/([^/]+)\/([^/]+)\/?$/);
  if (!match) throw Error('链接格式不匹配，请复制 PoE2 搜索页面的完整网址。');
  const encoded = decodeURIComponent(match[2]);
  if (!encoded.startsWith('H4sI'))
    throw Error(
      '这是短链接，里面没有完整筛选条件。请在官方页面打开后复制包含 H4sI 的长链接，或粘贴搜索 JSON；失效短链接无法离线恢复。',
    );
  try {
    const base = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base + '='.repeat((4 - (base.length % 4)) % 4)), (c) =>
      c.charCodeAt(0),
    );
    const reader = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'))
      .getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 150000) {
        await reader.cancel();
        throw Error('解压后数据过大');
      }
      chunks.push(value);
    }
    const all = new Uint8Array(size);
    let offset = 0;
    for (const c of chunks) {
      all.set(c, offset);
      offset += c.length;
    }
    return {
      data: JSON.parse(new TextDecoder().decode(all)),
      source: text,
      league: decodeURIComponent(match[1]),
    };
  } catch {
    throw Error('无法解码链接，可能复制不完整、内容损坏或条件过多。');
  }
}
export function convertTradeQuery(
  data: any,
  source = '',
  league = '',
  dictionary: Dictionary = {},
): { archive: Archive; warnings: string[] } {
  const q = object(data?.query) ? data.query : data;
  if (!object(q) || !['stats', 'filters', 'status', 'name', 'type', 'term'].some((k) => k in q))
    throw Error('没有找到可识别的市集搜索条件。');
  const warnings: string[] = [];
  let unknown = 0;
  const row = (text: string, min = '', max = '', enabled = true): Row => ({
    id: uid(),
    text,
    min,
    max,
    enabled,
    weight: '',
  });
  const groups: Group[] = [];
  if (q.stats !== undefined && !Array.isArray(q.stats)) throw Error('词条分组格式不正确。');
  for (const g of q.stats || []) {
    if (!object(g) || !Array.isArray(g.filters)) throw Error('词条分组格式不正确。');
    const types: Record<string, Group['type']> = {
      and: 'AND',
      not: 'NOT',
      count: 'COUNT',
      weight: 'WEIGHTED SUM',
      or: 'COUNT',
    };
    const type = types[g.type];
    if (!type) {
      warnings.push(`未转换分组逻辑 ${val(g.type)}，已保留原始 JSON。`);
      continue;
    }
    if (g.type === 'or') warnings.push('OR 分组已转换为 COUNT，最小匹配数为 1。');
    groups.push({
      id: uid(),
      tradeRef: JSON.stringify({ ...g, filters: undefined }),
      type,
      enabled: !g.disabled,
      min: g.type === 'or' ? '1' : val(g.value?.min),
      max: val(g.value?.max),
      rows: g.filters.map((f: any) => {
        if (!object(f) || typeof f.id !== 'string') throw Error('词条编号格式不正确。');
        let text = dictionary[f.id];
        if (!text) {
          unknown++;
          text = f.id;
        }
        const prefix = f.id.split('.')[0];
        const tag =
          prefix === 'explicit'
            ? 'none'
            : prefix === 'rune'
              ? 'augment'
              : statTags.includes(prefix as any)
                ? prefix
                : 'none';
        if (f.value?.option !== undefined)
          warnings.push(
            `词条 ${f.id} 的选项 ${val(f.value.option)} 已保留在原始 JSON，请手动核对。`,
          );
        return {
          ...row(text, val(f.value?.min), val(f.value?.max), !f.disabled),
          statId: f.id,
          tradeRef: JSON.stringify(f),
          tag,
          weight: val(f.value?.weight ?? f.weight),
        };
      }) as Row[],
    });
  }
  const sections: Archive['sections'] = [];
  const basics: Row[] = [];
  for (const key of ['name', 'type', 'term', 'status'])
    if (q[key] !== undefined)
      basics.push({
        ...row(
          (
            {
              name: 'Item Name',
              type: 'Item Type',
              term: 'Search Text',
              status: 'Seller Status',
            } as any
          )[key],
          val(q[key]?.option ?? q[key]),
        ),
        tradeRef: JSON.stringify({ key, top: true, raw: q[key] }),
      });
  if (basics.length) sections.push({ name: 'SEARCH SETTINGS', rows: basics });
  if (q.filters !== undefined && !object(q.filters)) throw Error('基础筛选条件格式不正确。');
  for (const [key, group] of Object.entries(q.filters || {}) as [string, any][]) {
    if (!object(group) || !object(group.filters)) {
      warnings.push(`未转换 ${key}，请核对原始 JSON。`);
      continue;
    }
    const rows = Object.entries(group.filters).map(([id, v]: [string, any]) => ({
      ...row(
        id,
        object(v)
          ? val(
              filterDefinitions.find((f) => f.group === key && f.id === id)?.minMax
                ? v.min
                : (v.min ?? v.option ?? v.input),
            )
          : val(v),
        object(v) ? val(v.max) : '',
        !group.disabled,
      ),
      ...(id === 'price' ? { option: val(v.option) } : {}),
      tradeRef: JSON.stringify({
        group: key,
        key: id,
        raw: v,
        groupRaw: { ...group, filters: undefined },
      }),
    }));
    sections.push({ name: (group.disabled ? '[未启用] ' : '') + key, rows });
  }
  if (unknown) warnings.unshift(`${unknown} 条词条未匹配到名称，已保留原始编号，请手动补全。`);
  if (Object.keys(q.filters || {}).length)
    warnings.push('基础条件已按官方字段转换；数值 0、范围、选项和禁用状态均已保留。');
  const categoryCode = val(q.filters?.type_filters?.filters?.category?.option);
  const category: Archive['category'] = categoryCode.startsWith('weapon')
    ? '武器'
    : categoryCode.startsWith('armour')
      ? '护甲'
      : categoryCode.startsWith('accessory')
        ? '首饰'
        : categoryCode.startsWith('jewel')
          ? '珠宝'
          : categoryCode.includes('tablet')
            ? '碑牌'
            : '其他';
  const result = archiveSchema.safeParse({
    id: uid(),
    title: val(q.name?.option ?? q.name ?? q.type?.option ?? q.type) || '导入的市集搜索',
    category,
    league,
    source,
    originalSource: source,
    notes: ['从市集搜索导入。请检查条件和档案分类后保存。', ...new Set(warnings)].join('\n'),
    sections: normaliseSections(sections),
    groups,
    importedQuery: JSON.stringify(data),
    updatedAt: undefined,
  });
  if (!result.success) throw Error('条件数量或文字长度超过档案限制，未导入。请减少条件后重试。');
  return { archive: result.data, warnings: [...new Set(warnings)] };
}
