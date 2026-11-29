import type { Archive } from './archive-data.ts';
export function orderedArchives(items: Archive[]): Archive[] {
  return [...items].sort(
    (a, b) =>
      (a.sortOrder ?? Number.MAX_VALUE) - (b.sortOrder ?? Number.MAX_VALUE) ||
      (b.updatedAt ?? 0) - (a.updatedAt ?? 0) ||
      a.title.localeCompare(b.title, 'zh-CN') ||
      a.id.localeCompare(b.id),
  );
}
export function movedArchiveIds(items: Archive[], id: string, delta: number) {
  const ids = orderedArchives(items).map((a) => a.id);
  const from = ids.indexOf(id),
    to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  return ids;
}
