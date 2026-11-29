import { z } from 'zod';
import type { Archive } from './archive-data.ts';
import { categories } from './archive-data.ts';
export const defaultDirectoryGroups = categories.map((name) => ({ id: name, name }));
export const directoryGroupsSchema = z
  .array(z.object({ id: z.string().min(1).max(100), name: z.string().trim().min(1).max(60) }))
  .min(1)
  .max(100)
  .refine(
    (groups) =>
      new Set(groups.map((g) => g.id)).size === groups.length &&
      new Set(groups.map((g) => g.name.toLowerCase())).size === groups.length &&
      groups.some((g) => g.id === '其他'),
    '分组名称不能重复，且必须保留其他分组',
  );
export type DirectoryGroup = z.infer<typeof directoryGroupsSchema>[number];
export function archiveGroup(a: Archive, groups: DirectoryGroup[]) {
  const id = a.directoryGroup ?? a.category ?? '其他';
  return groups.some((g) => g.id === id) ? id : '其他';
}
export const LOCAL_GROUPS_KEY = 'poe2-directory-groups-v1';
export function readDirectoryGroups() {
  const raw = localStorage.getItem(LOCAL_GROUPS_KEY);
  return raw
    ? directoryGroupsSchema.parse(JSON.parse(raw))
    : structuredClone(defaultDirectoryGroups);
}
export function saveDirectoryGroups(groups: DirectoryGroup[]) {
  const checked = directoryGroupsSchema.parse(groups);
  localStorage.setItem(LOCAL_GROUPS_KEY, JSON.stringify(checked));
  return checked;
}
