import { z } from 'zod';
export const categories = ['碑牌', '武器', '护甲', '首饰', '珠宝', '其他'] as const;
export type Category = (typeof categories)[number];
const value = z.string().max(600);
export const statTags = [
  'none',
  'pseudo',
  'explicit',
  'implicit',
  'fractured',
  'crafted',
  'enchant',
  'augment',
  'desecrated',
  'sanctum',
  'skill',
] as const;
export const rowSchema = z.object({
  id: z.string(),
  text: z.string().max(1000),
  statId: z.string().max(200).optional(),
  tradeRef: z.string().max(10000).optional(),
  tag: z.enum(statTags).optional(),
  min: value,
  max: value,
  option: value.optional(),
  weight: value,
  enabled: z.boolean(),
});
export const groupSchema = z.object({
  id: z.string(),
  type: z.enum(['AND', 'COUNT', 'WEIGHTED SUM', 'NOT']),
  min: value,
  max: value,
  enabled: z.boolean(),
  tradeRef: z.string().max(10000).optional(),
  rows: z.array(rowSchema).max(100),
});
export const archiveSchema = z
  .object({
    id: z.string().min(1).max(100),
    title: z.string().trim().min(1).max(150),
    category: z.enum(categories).optional(),
    league: value,
    source: z.string().max(100000),
    originalSource: z.string().max(100000).optional(),
    linkError: z.string().max(2000).optional(),
    directoryGroup: z.string().min(1).max(100).optional(),
    sortOrder: z.number().finite().nonnegative().optional(),
    notes: z.string().max(10000),
    sections: z.array(z.object({ name: value, rows: z.array(rowSchema).max(100) })).max(30),
    groups: z.array(groupSchema).max(40),
    importedQuery: z.string().max(150000).optional(),
    updatedAt: z.number().optional(),
  })
  .transform((a) => ({
    ...a,
    category: a.category ?? (a.title.startsWith('碑牌') ? ('碑牌' as const) : ('其他' as const)),
  }));
export type Archive = z.infer<typeof archiveSchema>;
export type Row = z.infer<typeof rowSchema>;
export type Group = z.infer<typeof groupSchema>;

export { initialArchive } from '../data/initial-archive.ts';
