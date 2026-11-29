import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  Archive,
  archiveSchema,
  categories,
  Category,
  initialArchive,
  Row,
} from '../lib/archive-data';
import { normaliseSections } from '../lib/archive-form';
import { readLocalArchives, saveLocalArchives } from '../lib/local-archives';
import { regenerateTradeLink, repairLegacySkillTags } from '../lib/trade-export';
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const uid = () => crypto.randomUUID();

export function useMarketEditor() {
  const [showTradeImport, setShowTradeImport] = useState(() =>
    new URLSearchParams(location.search).has('import'),
  );
  const [current, setCurrent] = useState<Archive>(clone(initialArchive));
  const [publicArchives, setPublicArchives] = useState<Archive[]>([]);
  const [localArchives, setLocalArchives] = useState<Archive[]>([]);
  const [scope, setScope] = useState<'public' | 'local'>('local');
  const [isAdmin, setIsAdmin] = useState(false);
  const [localError, setLocalError] = useState('');
  const list = scope === 'public' ? publicArchives : localArchives;
  const canEdit = scope === 'local' || isAdmin;
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [undo, setUndo] = useState<Archive | null>(null);
  const [confirm, setConfirm] = useState<{ text: string; action: () => void } | null>(null);
  const upload = useRef<HTMLInputElement>(null);
  const currentRef = useRef(current);
  currentRef.current = current;
  async function load() {
    setLoading(true);
    setError('');
    setLocalError('');
    setMissing(false);
    let locals: Archive[] = [];
    let cloud: Archive[] = [];
    let admin = false;
    let cloudError = '';
    try {
      locals = readLocalArchives();
      setLocalArchives(locals);
    } catch {
      setLocalError('无法读取本地档案，原数据未改动。请检查浏览器存储权限。');
    }
    try {
      const r = await fetch('/market/api/archives', { cache: 'no-store' });
      const data = (await r.json()) as { archives: unknown[]; isAdmin: boolean; error?: string };
      if (!r.ok) throw Error(data.error);
      cloud = data.archives.map((a) => archiveSchema.parse(a));
      admin = data.isAdmin === true;
      setPublicArchives(cloud);
    } catch (e) {
      cloudError = e instanceof Error ? e.message : '公共档案读取失败';
      setError(cloudError);
    }
    setIsAdmin(admin);
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    const wanted = params.get('scope') === 'local' ? 'local' : 'public';
    if (id) {
      setScope(wanted);
      const found = (wanted === 'local' ? locals : cloud).find((a) => a.id === id);
      if (found) {
        setCurrent(
          repairLegacySkillTags({ ...found, sections: normaliseSections(found.sections) }),
        );
        setDirty(false);
        setEditing(false);
      } else {
        setError(cloudError || '找不到此档案，请返回目录选择。');
        setMissing(true);
        setLoading(false);
        return;
      }
    } else {
      const target = params.get('scope') === 'public' && admin ? 'public' : 'local';
      setScope(target);
      const a = clone(initialArchive);
      a.id = uid();
      if (params.has('new')) {
        a.title = '新档案';
        a.category = categories.includes(params.get('category') as Category)
          ? (params.get('category') as Category)
          : '其他';
        a.source = '';
        a.notes = '';
        a.groups = [];
        a.sections.forEach((s) =>
          s.rows.forEach((r) => {
            r.min = '';
            r.max = '';
          }),
        );
      }
      setCurrent(a);
      setDirty(true);
      setEditing(params.has('new'));
    }
    setUndo(null);
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    const onExit = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onExit);
    return () => window.removeEventListener('beforeunload', onExit);
  }, [dirty]);
  useEffect(() => {
    const ctx = (document as any).modelContext;
    if (!ctx?.registerTool) return;
    const lifecycle = new AbortController();
    Promise.resolve(
      ctx.registerTool(
        {
          name: 'read_current_trade_archive',
          title: '读取当前市集档案',
          description:
            'Read current archive including all terms, numeric values and enabled flags. Does not modify or save data.',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
          annotations: { readOnlyHint: true, untrustedContentHint: true },
          execute: (input: unknown) => {
            if (!input || typeof input !== 'object' || Object.keys(input).length)
              throw Error('Expected empty object');
            return clone(currentRef.current);
          },
        },
        { signal: lifecycle.signal },
      ),
    ).catch(() => {});
    return () => lifecycle.abort();
  }, []);
  function update(fn: (a: Archive) => void) {
    setCurrent((a) => {
      const next = clone(a);
      fn(next);
      return next;
    });
    setDirty(true);
  }
  async function copy(v: string) {
    try {
      await navigator.clipboard.writeText(v);
      toast.success('已复制', { description: v.length > 85 ? v.slice(0, 85) + '…' : v });
    } catch {
      toast.error('无法访问剪贴板，请选中文字后按 Ctrl+C。');
    }
  }
  async function save() {
    if (!canEdit || loading) return;
    const check = archiveSchema.safeParse(current);
    if (!check.success) {
      toast.error('请填写档案名称，并检查输入长度。');
      return;
    }
    setSaving(true);
    try {
      let prepared: Archive;
      try {
        prepared = await regenerateTradeLink(check.data);
      } catch (e) {
        prepared = {
          ...check.data,
          originalSource: check.data.originalSource || check.data.source,
          source: '',
          linkError: (e instanceof Error ? e.message : '无法生成链接').slice(0, 2000),
        };
      }
      let data: Archive;
      if (scope === 'local') {
        data = { ...prepared, updatedAt: Date.now() };
        setLocalArchives(saveLocalArchives([data]));
        setLocalError('');
      } else {
        const res = await fetch('/market/api/archives', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(prepared),
        });
        const raw = await res.json();
        if (!res.ok) throw Error((raw as { error: string }).error);
        data = archiveSchema.parse(raw);
        setPublicArchives((a) => [data, ...a.filter((x) => x.id !== data.id)]);
      }
      setCurrent(data);
      setDirty(false);
      window.history.replaceState(
        null,
        '',
        '/market/editor?scope=' + scope + '&id=' + encodeURIComponent(data.id),
      );
      if (data.linkError)
        toast.warning('档案已保存，市集链接待补全', { description: data.linkError });
      else toast.success('档案已保存，市集链接已更新');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '保存失败，请导出备份。');
    } finally {
      setSaving(false);
    }
  }
  function guard(action: () => void) {
    if (dirty) setConfirm({ text: '当前修改尚未保存。继续会放弃这些修改。', action });
    else action();
  }
  function selectArchive(id: string) {
    const a = list.find((x) => x.id === id);
    if (a)
      guard(() => {
        setCurrent(repairLegacySkillTags({ ...clone(a), sections: normaliseSections(a.sections) }));
        setDirty(false);
        setEditing(false);
        setUndo(null);
        window.history.replaceState(
          null,
          '',
          '/market/editor?scope=' + scope + '&id=' + encodeURIComponent(id),
        );
      });
  }
  function fresh() {
    guard(() => {
      const a = clone(initialArchive);
      a.id = uid();
      a.title = '新档案';
      a.category = '其他';
      a.source = '';
      a.notes = '';
      a.groups = [];
      a.sections.forEach((s) =>
        s.rows.forEach((r) => {
          r.min = '';
          r.max = '';
        }),
      );
      if (!isAdmin) setScope('local');
      setCurrent(a);
      setEditing(true);
      setDirty(true);
      setUndo(null);
    });
  }
  function duplicate() {
    setCurrent({
      ...clone(current),
      id: uid(),
      title: current.title + ' · 本地副本',
      updatedAt: undefined,
      directoryGroup: undefined,
      sortOrder: undefined,
    });
    setScope('local');
    setEditing(true);
    setDirty(true);
    setUndo(null);
  }
  function publishCopy() {
    if (!isAdmin) return;
    setCurrent({
      ...clone(current),
      id: uid(),
      updatedAt: undefined,
      directoryGroup: undefined,
      sortOrder: undefined,
    });
    setScope('public');
    setEditing(true);
    setDirty(true);
    setUndo(null);
    toast.info('已创建公共草稿，点击「保存公共档案」后才会发布。');
  }
  function download() {
    const data = JSON.stringify(
      {
        format: 'poe2-trade-archive',
        version: 1,
        archives: [current, ...list.filter((a) => a.id !== current.id)],
      },
      null,
      2,
    );
    const u = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = u;
    a.download = 'poe2-archives-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(u);
    toast.success('备份已导出，包含当前未保存修改');
  }
  async function importFile(file: File) {
    if (file.size > 2000000) {
      toast.error('备份文件不能超过 2MB');
      return;
    }
    try {
      const parsed = JSON.parse(await file.text());
      if (
        parsed.format !== 'poe2-trade-archive' ||
        parsed.version !== 1 ||
        !Array.isArray(parsed.archives) ||
        !parsed.archives.length ||
        parsed.archives.length > 100
      )
        throw Error('请选择本页导出的有效备份');
      const items: Archive[] = parsed.archives.map((v: unknown) => ({
        ...archiveSchema.parse(v),
        id: uid(),
        updatedAt: Date.now(),
      }));
      guard(() => {
        try {
          setLocalArchives(saveLocalArchives(items));
          setScope('local');
          setCurrent(
            repairLegacySkillTags({ ...items[0], sections: normaliseSections(items[0].sections) }),
          );
          setDirty(false);
          setEditing(true);
          setLocalError('');
          window.history.replaceState(
            null,
            '',
            '/market/editor?scope=local&id=' + encodeURIComponent(items[0].id),
          );
          toast.success('备份已导入本地，没有上传公共档案。');
        } catch {
          toast.error('本地保存失败，请检查存储权限或空间。原备份未改动。');
        }
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '备份格式无效');
    }
  }
  function removeRow(gi: number, ri: number) {
    setUndo(clone(current));
    update((a) => a.groups[gi].rows.splice(ri, 1));
  }
  const newRow = (): Row => ({ id: uid(), text: '', min: '', max: '', weight: '', enabled: true });
  return {
    showTradeImport,
    setShowTradeImport,
    current,
    setCurrent,
    scope,
    setScope,
    isAdmin,
    localError,
    list,
    canEdit,
    editing,
    setEditing,
    dirty,
    setDirty,
    loading,
    error,
    missing,
    saving,
    undo,
    setUndo,
    confirm,
    setConfirm,
    upload,
    load,
    update,
    copy,
    save,
    guard,
    selectArchive,
    fresh,
    duplicate,
    publishCopy,
    download,
    importFile,
    removeRow,
    newRow,
  };
}
