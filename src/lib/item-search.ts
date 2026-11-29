import type { Archive } from './archive-data.ts';
export const itemSearchFields = ['Item Name', 'Item Type', 'Search Text'] as const;
export type ItemSearchField = (typeof itemSearchFields)[number];
export function readItemSearch(a: Archive) {
  const rows = a.sections.flatMap((s) => s.rows);
  const name = rows.find((r) => r.text === 'Item Name')?.min || '';
  const type = rows.find((r) => r.text === 'Item Type')?.min || '';
  const term = rows.find((r) => r.text === 'Search Text')?.min || '';
  return { name, type, term, display: [name, type, term].filter((v) => v.trim()).join(' ') };
}
export function setItemSearchField(a: Archive, field: ItemSearchField, value: string) {
  let row = a.sections.flatMap((s) => s.rows).find((r) => r.text === field);
  if (!row) {
    let section = a.sections.find((s) => s.name === 'TYPE FILTERS');
    if (!section) {
      section = { name: 'TYPE FILTERS', rows: [] };
      a.sections.unshift(section);
    }
    row = { id: crypto.randomUUID(), text: field, min: '', max: '', weight: '', enabled: true };
    section.rows.push(row);
  }
  row.min = value;
  row.max = '';
  row.enabled = true;
}
// Keep exact imported name/type metadata until the single search text is edited.
export function setItemSearchText(a: Archive, value: string) {
  if (value === readItemSearch(a).display) return;
  for (const s of a.sections)
    s.rows = s.rows.filter((r) => !itemSearchFields.includes(r.text as ItemSearchField));
  setItemSearchField(a, 'Search Text', value);
}
