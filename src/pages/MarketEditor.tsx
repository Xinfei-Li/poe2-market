import {
  Archive as ArchiveIcon,
  BookOpen,
  Copy,
  Download,
  ExternalLink,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import BasicFilterRow from '../components/market/basic-filter-row';
import ItemSearchBar from '../components/market/item-search-bar';
import StatTextEditor from '../components/market/stat-text-editor';
import TradeImportPanel from '../components/market/trade-import-panel';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '../components/ui/alert-dialog';
import { Checkbox } from '../components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Toaster } from '../components/ui/sonner';
import { categories, Category, Row, statTags } from '../lib/archive-data';
import { applyTradeImport } from '../lib/archive-form';
import { itemSearchFields, setItemSearchText } from '../lib/item-search';
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const uid = () => crypto.randomUUID();

import { useMarketEditor } from '../hooks/useMarketEditor';
export default function ArchiveApp() {
  const {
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
  } = useMarketEditor();
  function field(
    v: string,
    change: (v: string) => void,
    label: string,
    placeholder = 'MIN',
    wide = false,
  ) {
    return editing ? (
      <input
        disabled={saving}
        className={wide ? 'text-input' : 'value-input'}
        aria-label={label}
        value={v}
        placeholder={placeholder}
        onChange={(e) => change(e.target.value)}
      />
    ) : (
      <button
        type="button"
        className={wide ? 'copy-text' : 'copy-value'}
        title={v ? '点击复制：' + v : label + '未填写'}
        aria-label={v ? '复制 ' + v : label + '未填写'}
        onClick={() => v && copy(v)}
      >
        {v || <span className="placeholder">{placeholder}</span>}
      </button>
    );
  }
  if (missing)
    return (
      <main className="workbench">
        <div className="error-banner" role="alert">
          {error} <a href="/market/">返回目录</a> ·{' '}
          <button onClick={() => void load()}>重新读取</button>
        </div>
      </main>
    );
  return (
    <>
      <Toaster theme="dark" position="bottom-center" richColors />
      <header className="masthead">
        <img
          className="original-logo"
          src="/market/poe2-logo.png"
          width="256"
          height="192"
          alt="Path of Exile II Trade — 市集档案"
        />
      </header>
      <main className="workbench">
        <nav className="topnav">
          <button
            className="directory-back"
            disabled={saving}
            onClick={() => guard(() => window.location.assign('/market/'))}
          >
            ← 档案目录
          </button>
          <span className="active-tab">
            <ArchiveIcon size={16} /> 筛选条件档案
          </span>
          <span className="private-label">{isAdmin ? '站长模式' : '访客模式'}</span>
        </nav>
        <div className="archive-bar">
          <div className="archive-picker">
            <label>{scope === 'public' ? '公共档案' : '本地档案'}</label>
            <Select
              value={list.some((x) => x.id === current.id) ? current.id : undefined}
              onValueChange={selectArchive}
            >
              <SelectTrigger aria-label="选择已保存档案">
                <SelectValue placeholder={loading ? '正在读取…' : current.title} />
              </SelectTrigger>
              <SelectContent>
                {list.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.title}
                    {!a.updatedAt ? ' · 待保存' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="archive-tools">
            <button
              className="save-button"
              onClick={() => void save()}
              disabled={loading || saving || !canEdit || (scope === 'public' && !!error)}
            >
              <Save size={16} />{' '}
              {saving
                ? '保存中…'
                : scope === 'local'
                  ? '保存到本地'
                  : isAdmin
                    ? '保存公共档案'
                    : '公共档案只读'}
            </button>
            <button disabled={loading || saving} onClick={() => setShowTradeImport((v) => !v)}>
              导入市集链接
            </button>
            <button onClick={fresh} disabled={loading || saving}>
              <Plus size={15} /> 新建
            </button>
            <button onClick={duplicate} disabled={loading || saving}>
              <Copy size={14} /> 创建本地副本
            </button>
            {isAdmin && scope === 'local' && (
              <button onClick={publishCopy} disabled={loading || saving}>
                转为公共草稿
              </button>
            )}
            <button onClick={download}>
              <Download size={15} /> 导出备份
            </button>
            <button onClick={() => upload.current?.click()} disabled={loading || saving}>
              <Upload size={15} /> 导入
            </button>
            <input
              type="file"
              hidden
              ref={upload}
              accept=".json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>
        {showTradeImport && !loading && (
          <TradeImportPanel
            onClose={() => setShowTradeImport(false)}
            onImport={(a) =>
              guard(() => {
                const fork = scope === 'public' && !isAdmin;
                const imported = applyTradeImport(current, a, fork);
                setCurrent(imported);
                if (fork) {
                  setScope('local');
                  window.history.replaceState(null, '', '/market/editor?scope=local&new=1');
                }
                setDirty(true);
                setEditing(true);
                setUndo(null);
                setShowTradeImport(false);
                toast.success(
                  fork ? '已导入本地副本，请保存。' : '筛选条件已导入当前档案，请保存。',
                );
              })
            }
          />
        )}
        {error && (
          <div className="error-banner" role="alert">
            {error} <button onClick={() => guard(() => void load())}>重新读取</button>
          </div>
        )}
        {localError && (
          <div className="error-banner" role="alert">
            {localError}
          </div>
        )}
        <div className="storage-notice">
          {scope === 'public'
            ? isAdmin
              ? '公共档案 · 只有你能修改，访客只读。'
              : '公共档案 · 只读；可创建本地副本后修改。'
            : '本地档案 · 仅存当前浏览器，不会上传。清理浏览器数据会丢失，请导出备份。'}
        </div>
        <div className="titlebar">
          <div className="archive-title">
            {field(
              current.title,
              (v) => update((a) => (a.title = v)),
              '档案名称',
              '档案名称',
              true,
            )}
            <div className="save-status" aria-live="polite">
              {saving
                ? '正在保存…'
                : dirty
                  ? '有未保存的修改'
                  : current.updatedAt
                    ? '已保存 · ' + new Date(current.updatedAt).toLocaleString('zh-CN')
                    : '尚未保存'}
            </div>
          </div>
          <div className="mode-switch">
            <button className={!editing ? 'selected' : ''} onClick={() => setEditing(false)}>
              <Copy size={15} /> 点击复制
            </button>
            <button
              disabled={!canEdit || loading}
              className={editing ? 'selected' : ''}
              onClick={() => setEditing(true)}
            >
              <PenLine size={15} /> 编辑条件
            </button>
          </div>
        </div>
        <div className="help-line">
          <span>
            {editing
              ? '编辑词条、范围和权重；完成后点击「保存档案」。'
              : '点击任意词条或数值复制原文；灰色词条也可复制。'}
          </span>
          <span className="league">
            {field(current.league, (v) => update((a) => (a.league = v)), '赛季', '赛季', true)}
          </span>
        </div>
        <div className="category-bar">
          <label>档案分类</label>
          <Select
            value={current.category}
            disabled={loading || saving || !canEdit}
            onValueChange={(v) =>
              update((a) => {
                a.category = v as Category;
                a.directoryGroup = undefined;
                a.sortOrder = undefined;
              })
            }
          >
            <SelectTrigger aria-label="档案分类">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <small>{canEdit ? '修改分类后保存，目录会同步更新。' : '公共分类由站长维护。'}</small>
        </div>
        <ItemSearchBar
          archive={current}
          editing={editing && canEdit}
          disabled={loading || saving}
          onChange={(value) => update((a) => setItemSearchText(a, value))}
          onCopy={(v) => void copy(v)}
        />
        <fieldset disabled={saving} className="filters">
          <div className="left-column">
            {current.sections.map((section, si) => (
              <section className="filter-section" key={section.name}>
                <h2>
                  <span className="gold-square" /> {section.name}
                </h2>
                <div className={'basic-grid ' + (si === 0 || si === 5 ? 'full-rows' : '')}>
                  {section.rows.map((r, ri) =>
                    itemSearchFields.includes(
                      r.text as (typeof itemSearchFields)[number],
                    ) ? null : (
                      <BasicFilterRow
                        key={r.id}
                        row={r}
                        editing={editing}
                        disabled={saving}
                        onCopy={copy}
                        onChange={(value) => update((a) => (a.sections[si].rows[ri] = value))}
                      />
                    ),
                  )}
                </div>
              </section>
            ))}
            <section className="archive-notes">
              <h2>
                <BookOpen size={14} /> 存档备注
              </h2>
              {editing ? (
                <textarea
                  aria-label="档案备注"
                  value={current.notes}
                  onChange={(e) => update((a) => (a.notes = e.target.value))}
                  placeholder="记录用途、适用赛季或注意事项…"
                />
              ) : (
                <p>{current.notes || '暂无备注'}</p>
              )}
              {current.importedQuery && (
                <details className="original-query">
                  <summary>查看导入时的原始 JSON</summary>
                  <button type="button" onClick={() => copy(current.importedQuery!)}>
                    复制原始 JSON
                  </button>
                  <pre>{current.importedQuery}</pre>
                </details>
              )}
              {current.linkError && (
                <p className="link-error" role="status">
                  市集链接待补全：{current.linkError}
                </p>
              )}
              <label>当前条件的市集链接（保存时自动更新）</label>
              {editing ? (
                <input
                  aria-label="原始市集链接"
                  value={current.source}
                  onChange={(e) => update((a) => (a.source = e.target.value))}
                  placeholder="https://www.pathofexile.com/trade2/…"
                />
              ) : (
                <div className="source-row">
                  <button onClick={() => copy(current.source)} disabled={!current.source}>
                    <Copy size={14} /> 复制当前链接
                  </button>
                  {/^https:\/\/www\.pathofexile\.com\//.test(current.source) && (
                    <a href={current.source} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={14} /> 打开市集
                    </a>
                  )}
                </div>
              )}
              {current.originalSource && (
                <details className="original-query">
                  <summary>最初导入链接</summary>
                  <button type="button" onClick={() => copy(current.originalSource!)}>
                    复制最初链接
                  </button>
                </details>
              )}
              <small>保存时自动生成链接；无法转换的条件会提示，不会生成缺少条件的链接。</small>
            </section>
          </div>
          <div className="right-column">
            {current.groups.map((g, gi) => (
              <section className={'stat-group ' + (!g.enabled ? 'disabled-group' : '')} key={g.id}>
                <div className="group-heading">
                  <Checkbox
                    aria-label={'启用分组 ' + (gi + 1)}
                    checked={g.enabled}
                    disabled={!editing}
                    onCheckedChange={(v) => update((a) => (a.groups[gi].enabled = !!v))}
                  />
                  {editing ? (
                    <Select
                      value={g.type}
                      onValueChange={(v) => update((a) => (a.groups[gi].type = v as typeof g.type))}
                    >
                      <SelectTrigger className="group-select" aria-label="分组逻辑">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {['AND', 'COUNT', 'WEIGHTED SUM', 'NOT'].map((x) => (
                          <SelectItem key={x} value={x}>
                            {x}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <button className="group-name" onClick={() => copy(g.type)}>
                      {g.type}
                    </button>
                  )}
                  <div className="group-range">
                    {field(
                      g.min,
                      (v) => update((a) => (a.groups[gi].min = v)),
                      '分组最小值',
                      'MIN',
                    )}
                    {field(
                      g.max,
                      (v) => update((a) => (a.groups[gi].max = v)),
                      '分组最大值',
                      'MAX',
                    )}
                  </div>
                  {editing && (
                    <button
                      className="delete"
                      aria-label="删除分组"
                      onClick={() => {
                        setUndo(clone(current));
                        update((a) => a.groups.splice(gi, 1));
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
                <div className="stat-rows">
                  {g.rows.map((r, ri) => (
                    <div className={'stat-row ' + (!r.enabled ? 'disabled-row' : '')} key={r.id}>
                      <Checkbox
                        aria-label={'启用 ' + r.text}
                        checked={r.enabled}
                        disabled={!editing}
                        onCheckedChange={(v) =>
                          update((a) => (a.groups[gi].rows[ri].enabled = !!v))
                        }
                      />
                      <div className="term tagged-term">
                        {editing ? (
                          <Select
                            value={r.tag || 'none'}
                            onValueChange={(v) =>
                              update(
                                (a) => (a.groups[gi].rows[ri].tag = v as NonNullable<Row['tag']>),
                              )
                            }
                          >
                            <SelectTrigger
                              className="stat-tag-picker"
                              aria-label={'词条标签 ' + (ri + 1)}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="stat-tag-menu">
                              {statTags.map((tag) => (
                                <SelectItem key={tag} value={tag}>
                                  {tag === 'none' ? (
                                    <span className="stat-tag-none">无标签</span>
                                  ) : (
                                    <span className={'stat-tag stat-tag-' + tag}>{tag}</span>
                                  )}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : r.tag && r.tag !== 'none' ? (
                          <button
                            type="button"
                            className={'stat-tag stat-tag-' + r.tag}
                            onClick={() => copy(r.tag!)}
                            title="点击复制标签"
                          >
                            {r.tag}
                          </button>
                        ) : null}
                        <div className="stat-term-text">
                          {editing ? (
                            <StatTextEditor
                              row={r}
                              disabled={saving}
                              onChange={(value) => update((a) => (a.groups[gi].rows[ri] = value))}
                            />
                          ) : (
                            field(r.text, () => {}, '词条', '填写英文或中文词条', true)
                          )}
                        </div>
                      </div>
                      {g.type === 'WEIGHTED SUM' && (
                        <div className="weight">
                          {field(
                            r.weight,
                            (v) => update((a) => (a.groups[gi].rows[ri].weight = v)),
                            '权重',
                            '权重',
                          )}
                        </div>
                      )}
                      <div className="stat-range">
                        {field(
                          r.min,
                          (v) => update((a) => (a.groups[gi].rows[ri].min = v)),
                          '词条最小值',
                          'MIN',
                        )}
                        {field(
                          r.max,
                          (v) => update((a) => (a.groups[gi].rows[ri].max = v)),
                          '词条最大值',
                          'MAX',
                        )}
                      </div>
                      {editing && (
                        <button
                          className="delete"
                          aria-label="删除词条"
                          onClick={() => removeRow(gi, ri)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <button
                  disabled={!canEdit || loading}
                  className="add-stat"
                  onClick={() => {
                    setEditing(true);
                    update((a) => a.groups[gi].rows.push(newRow()));
                  }}
                >
                  + ADD STAT FILTER
                </button>
              </section>
            ))}
            {current.groups.length === 0 && (
              <div className="empty-state">
                还没有词条分组
                <br />
                <small>切换到编辑模式，添加 AND、COUNT 或 WEIGHTED SUM 分组。</small>
              </div>
            )}
            {editing && (
              <div className="group-actions">
                {undo && (
                  <button
                    onClick={() => {
                      setCurrent(undo);
                      setUndo(null);
                      setDirty(true);
                    }}
                  >
                    <RotateCcw size={14} /> 撤销删除
                  </button>
                )}
                <button
                  className="add-group"
                  onClick={() =>
                    update((a) =>
                      a.groups.push({
                        id: uid(),
                        type: 'AND',
                        enabled: true,
                        min: '',
                        max: '',
                        rows: [newRow()],
                      }),
                    )
                  }
                >
                  <Plus size={14} /> ADD STAT GROUP · 添加分组
                </button>
              </div>
            )}
          </div>
        </fieldset>
        <footer className="actionbar">
          <span>
            {current.groups.length} 个分组 · {current.groups.reduce((n, g) => n + g.rows.length, 0)}{' '}
            条词条
          </span>
          <button
            className="save-button"
            onClick={() => void save()}
            disabled={loading || saving || !canEdit || (scope === 'public' && !!error)}
          >
            <Save size={16} />{' '}
            {saving
              ? '保存中…'
              : scope === 'local'
                ? '保存到本地'
                : isAdmin
                  ? '保存公共档案'
                  : '公共档案只读'}
          </button>
          <button
            className="copy-all"
            onClick={() =>
              copy(
                [
                  current.title,
                  current.league,
                  ...current.sections.flatMap((s) =>
                    s.rows
                      .filter((r) => r.min || r.max || r.option)
                      .map(
                        (r) =>
                          r.text +
                          ': ' +
                          r.min +
                          (r.max ? ' — ' + r.max : '') +
                          (r.option ? ' | ' + r.option : ''),
                      ),
                  ),
                  ...current.groups.flatMap((g) => [
                    '[' +
                      g.type +
                      '] ' +
                      (g.enabled ? '' : '(未启用) ') +
                      g.min +
                      (g.max ? ' — ' + g.max : ''),
                    ...g.rows.map(
                      (r) =>
                        (r.enabled ? '' : '(未启用) ') +
                        (r.tag && r.tag !== 'none' ? '[' + r.tag.toUpperCase() + '] ' : '') +
                        r.text +
                        ' | MIN: ' +
                        r.min +
                        ' | MAX: ' +
                        r.max +
                        (r.weight ? ' | WEIGHT: ' + r.weight : ''),
                    ),
                  ]),
                ].join('\n'),
              )
            }
          >
            <Copy size={14} /> 复制全部条件
          </button>
        </footer>
      </main>
      <AlertDialog open={!!confirm} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogTitle>放弃未保存的修改？</AlertDialogTitle>
          <AlertDialogDescription>{confirm?.text}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>返回编辑</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                confirm?.action();
                setConfirm(null);
              }}
            >
              继续
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
