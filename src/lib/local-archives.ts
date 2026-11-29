import type { Archive } from './archive-data.ts';
import { archiveSchema } from './archive-data.ts';
export const LOCAL_ARCHIVES_KEY = 'poe2-local-archives-v1';
export function readLocalArchives(): Archive[] {
  const raw = localStorage.getItem(LOCAL_ARCHIVES_KEY);
  if (!raw) return [];
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) throw Error('本地档案格式异常，已保留原数据。');
  return data.map((a) => archiveSchema.parse(a));
}
export function saveLocalArchives(items: Archive[]): Archive[] {
  const existing = readLocalArchives();
  const checked = items.map((a) => archiveSchema.parse(a));
  const ids = new Set(checked.map((a) => a.id));
  const all = [...checked, ...existing.filter((a) => !ids.has(a.id))];
  localStorage.setItem(LOCAL_ARCHIVES_KEY, JSON.stringify(all));
  return all;
}

export function deleteLocalArchive(id: string): Archive[] {
  const remaining = readLocalArchives().filter((a) => a.id !== id);
  localStorage.setItem(LOCAL_ARCHIVES_KEY, JSON.stringify(remaining));
  return remaining;
}
