import { filterDefinition, filterDefinitions } from '../data/filter-definitions.ts';
import type { Archive, Row } from './archive-data.ts';
import { initialArchive } from './archive-data.ts';
export const sectionNames: Record<string, string> = {
  type_filters: 'TYPE FILTERS',
  equipment_filters: 'EQUIPMENT FILTERS',
  weapon_filters: 'EQUIPMENT FILTERS',
  armour_filters: 'EQUIPMENT FILTERS',
  req_filters: 'REQUIREMENTS',
  requirements_filters: 'REQUIREMENTS',
  map_filters: 'ENDGAME FILTERS',
  endgame_filters: 'ENDGAME FILTERS',
  misc_filters: 'MISCELLANEOUS',
  trade_filters: 'TRADE FILTERS',
};
export const labels: Record<string, string> = {
  category: 'Item Category',
  rarity: 'Item Rarity',
  ilvl: 'Item Level',
  quality: 'Item Quality',
  damage: 'Damage',
  aps: 'Attacks per Second',
  crit: 'Critical Chance',
  dps: 'Damage per Second',
  pdps: 'Physical DPS',
  edps: 'Elemental DPS',
  ar: 'Armour',
  ev: 'Evasion',
  es: 'Energy Shield',
  block: 'Block',
  spirit: 'Spirit',
  level: 'Level',
  str: 'Strength',
  dex: 'Dexterity',
  int: 'Intelligence',
  gem_level: 'Gem Level',
  gem_sockets: 'Gem Sockets',
  area_level: 'Area Level',
  stack_size: 'Stack Size',
  identified: 'Identified',
  corrupted: 'Corrupted',
  mirrored: 'Mirrored',
  fractured: 'Fractured',
  crafted: 'Crafted',
  desecrated: 'Desecrated',
  seller: 'Seller Account',
  account: 'Seller Account',
  collapse: 'Collapse Listings by Account',
  indexed: 'Listed',
  sale_type: 'Sale Type',
  price: 'Buyout Price',
  gold: 'Gold Fee',
  map_tier: 'Waystone Tier',
};
export const options: Record<string, Record<string, string>> = Object.fromEntries(
  filterDefinitions
    .filter((f) => f.option)
    .map((f) => [f.text, Object.fromEntries(f.option!.options.map((o) => [o.id ?? '', o.text]))]),
);
for (const f of filterDefinitions)
  labels[f.id] = f.text === 'Waystone Packsize' ? 'Waystone Pack Size' : f.text;
export function displayOption(text: string, value: string) {
  const aliases: Record<string, string> = {
    'Non-Unique': 'Any Non-Unique',
    Weapon: 'Any Weapon',
    Armour: 'Any Armour',
    Jewel: 'Any Jewel',
    Online: 'In Person (Online)',
  };
  if (text === 'Collapse Listings by Account' && ['false', 'Any'].includes(value)) return 'No';
  return options[text]?.[value] ?? aliases[value] ?? value;
}
export function normaliseSections(input: Archive['sections']): Archive['sections'] {
  const result: Archive['sections'] = initialArchive.sections.map((s) => ({
    name: s.name,
    rows: s.rows.map((r) => ({
      ...r,
      id: crypto.randomUUID(),
      min: '',
      max: '',
      weight: '',
      enabled: true,
    })),
  }));
  for (const section of input) {
    const disabled = section.name.startsWith('[未启用] ');
    const name = section.name.replace(/^\[未启用\] /, '');
    for (const original of section.rows) {
      const text = labels[original.text] || original.text;
      const targetName =
        name === 'SEARCH SETTINGS'
          ? text === 'Seller Status'
            ? 'TRADE FILTERS'
            : 'TYPE FILTERS'
          : sectionNames[name] || name;
      let target = result.find((s) => s.name === targetName);
      if (!target) {
        target = { name: targetName, rows: [] };
        result.push(target);
      }
      const row: Row = {
        ...original,
        text,
        min: filterDefinition(text)?.minMax ? original.min : displayOption(text, original.min),
        enabled: !disabled && original.enabled,
      };
      if (row.tradeRef) {
        const ref = JSON.parse(row.tradeRef);
        if (ref.displayMin === undefined) {
          ref.displayMin = row.min;
          row.tradeRef = JSON.stringify(ref);
        }
      }
      const i = target.rows.findIndex((r) => r.text === text);
      if (i < 0) target.rows.push(row);
      else target.rows[i] = row;
    }
  }
  // Price currency used to be a separate row. Fold it into the price control.
  for (const section of result) {
    const price = section.rows.find((r) => r.text === 'Buyout Price');
    const legacy = section.rows.find((r) => r.text === 'Price Currency');
    if (price) {
      const raw = price.tradeRef ? JSON.parse(price.tradeRef).raw : undefined;
      if (raw?.min === undefined && raw?.option !== undefined && price.min === String(raw.option))
        price.min = '';
      if (price.option === undefined) {
        const currency = legacy?.min;
        price.option =
          raw?.option ??
          Object.entries(options['Buyout Price']).find(
            ([id, label]) => id === currency || label === currency,
          )?.[0] ??
          '';
      }
    }
    section.rows = section.rows.filter((r) => r.text !== 'Price Currency');
  }
  return result;
}
export function applyTradeImport(current: Archive, incoming: Archive, fork = false): Archive {
  return {
    ...current,
    ...incoming,
    id: fork ? crypto.randomUUID() : current.id,
    title: current.title && current.title !== '新档案' ? current.title : incoming.title,
    category: incoming.category === '其他' ? current.category : incoming.category,
    notes: [current.notes, incoming.notes].filter(Boolean).join('\n\n').slice(0, 10000),
    updatedAt: fork ? undefined : current.updatedAt,
    sections: normaliseSections(incoming.sections),
  };
}
export function officialTradeUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      ['www.pathofexile.com', 'pathofexile.com'].includes(url.hostname) &&
      url.pathname.startsWith('/trade2/')
    )
      return url.href;
  } catch {}
}
