import { Archive as ArchiveIcon, ChevronRight, ExternalLink, FolderOpen, Plus } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { officialTradeUrl } from '../lib/archive-form';
import { orderedArchives } from '../lib/archive-order';
import { archiveGroup } from '../lib/directory-groups';

import { useMarketDirectory } from '../hooks/useMarketDirectory';
export default function Directory() {
  const {
    publicArchives,
    localArchives,
    query,
    setQuery,
    sort,
    setSort,
    selected,
    setSelected,
    target,
    setTarget,
    managing,
    setManaging,
    busy,
    actionError,
    setActionError,
    expanded,
    setExpanded,
    loading,
    error,
    localError,
    isAdmin,
    scope,
    setScope,
    load,
    rename,
    remove,
    move,
    createGroup,
    renameGroup,
    shiftGroup,
    removeGroup,
    moveToGroup,
    duplicate,
    archives,
    groups,
    needle,
    matches,
    filtered,
    canManage,
    newScope,
    newUrl,
  } = useMarketDirectory();

  return (
    <>
      <header className="masthead">
        <img
          className="original-logo"
          src="/market/poe2-logo.png"
          width="256"
          height="192"
          alt="Path of Exile II Trade — 市集档案"
        />
      </header>
      <main className="workbench directory">
        <nav className="topnav">
          <span className="active-tab">
            <ArchiveIcon size={16} /> 档案目录
          </span>
          <a className="directory-home-link" href="/">
            ← 返回主站
          </a>
          {isAdmin && (
            <form className="directory-editor-link" method="post" action="/market/logout">
              <span>站长模式 · </span>
              <button type="submit">退出登录</button>
            </form>
          )}
        </nav>
        <header className="directory-heading">
          <div>
            <h1>市集档案目录</h1>
            <p>
              {groups.length} 个分组 · {archives.length} 个档案
            </p>
          </div>
          <div className="directory-heading-actions">
            {(scope === 'local' || isAdmin) && (
              <button
                type="button"
                className="directory-manage"
                disabled={busy || loading || !!(scope === 'public' ? error : localError)}
                aria-pressed={managing}
                onClick={() => setManaging((v) => !v)}
              >
                {managing ? '完成管理' : '管理档案'}
              </button>
            )}
            <a className="save-button" href={newUrl}>
              <Plus size={16} /> {newScope === 'public' ? '新建公共档案' : '新建本地档案'}
            </a>
          </div>
        </header>
        {actionError && (
          <div className="error-banner" role="alert">
            {actionError}
          </div>
        )}
        <Tabs
          value={scope}
          onValueChange={(v) => {
            if (busy) return;
            setScope(v);
            setManaging(false);
            setSelected([]);
            setQuery('');
            setActionError('');
            window.history.replaceState(null, '', '/market/?scope=' + v);
          }}
          className="directory-tabs"
        >
          <div className="directory-tabbar">
            <TabsList aria-label="档案存储位置">
              <TabsTrigger value="public">公共档案 ({publicArchives.length})</TabsTrigger>
              <TabsTrigger value="local">我的本地档案 ({localArchives.length})</TabsTrigger>
            </TabsList>
          </div>
          {['public', 'local'].map((tab) => (
            <TabsContent key={tab} value={tab}>
              <div className="directory-controls">
                <p className="storage-notice">
                  {tab === 'public'
                    ? isAdmin
                      ? '你可以新增和修改公共档案，访客只能查看及复制。'
                      : '站长维护的公共档案。可查看、复制词条或创建自己的本地副本。'
                    : '这些档案仅保存在当前浏览器，不会上传，也不会向其他访客展示。请定期导出备份。'}
                </p>
                {(tab === 'public' ? error : localError) && (
                  <div className="error-banner" role="alert">
                    {tab === 'public' ? error : localError}{' '}
                    <button onClick={() => void load()}>重试</button>
                  </div>
                )}
                {!(loading && tab === 'public') && (
                  <>
                    <div className="directory-search-tools">
                      <input
                        type="search"
                        aria-label="搜索档案"
                        placeholder="搜索名称、赛季、备注或词条…"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setSelected([]);
                        }}
                      />
                      <select
                        aria-label="目录排序方式"
                        value={sort}
                        onChange={(e) => setSort(e.target.value)}
                      >
                        <option value="manual">自定义顺序</option>
                        <option value="recent">最近更新</option>
                        <option value="name">名称顺序</option>
                      </select>
                      <button
                        onClick={() =>
                          setExpanded(
                            Object.fromEntries(groups.map((g) => [scope + ':' + g.id, true])),
                          )
                        }
                      >
                        全部展开
                      </button>
                      <button onClick={() => setExpanded({})}>全部收起</button>
                      <span>
                        {filtered.length} / {archives.length} 个档案
                      </span>
                    </div>
                    {managing && canManage && (
                      <div className="directory-bulk">
                        <button disabled={busy} onClick={createGroup}>
                          ＋ 新建分组
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => setSelected(filtered.map((a) => a.id))}
                        >
                          全选搜索结果
                        </button>
                        <button disabled={busy || !selected.length} onClick={() => setSelected([])}>
                          取消选择
                        </button>
                        <span>已选 {selected.length} 个</span>
                        <select
                          aria-label="批量移动目标"
                          value={groups.some((g) => g.id === target) ? target : '其他'}
                          onChange={(e) => setTarget(e.target.value)}
                        >
                          {groups.map((g) => (
                            <option value={g.id} key={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                        <button
                          disabled={busy || !selected.length}
                          onClick={() =>
                            moveToGroup(
                              selected,
                              groups.some((g) => g.id === target) ? target : '其他',
                            )
                          }
                        >
                          移动所选
                        </button>
                      </div>
                    )}
                    <nav className="category-index" aria-label="分类目录">
                      {groups.map((g, i) => (
                        <a href={'#' + tab + '-category-' + i} key={g.id}>
                          <FolderOpen size={16} />
                          {g.name}
                          <span>
                            {archives.filter((a) => archiveGroup(a, groups) === g.id).length}
                          </span>
                        </a>
                      ))}
                    </nav>
                  </>
                )}
              </div>
              <div className="directory-results">
                {loading && tab === 'public' ? (
                  <div className="directory-loading" role="status">
                    正在读取公共档案…
                  </div>
                ) : (
                  <>
                    {archives.length === 0 && !(tab === 'public' ? error : localError) && (
                      <p className="directory-intro">
                        {tab === 'public'
                          ? '还没有公共档案。'
                          : '还没有本地档案。可以新建，或从公共档案创建副本。'}
                      </p>
                    )}
                    <div className="directory-sections">
                      {groups.map((g, i) => {
                        const c = g.name;
                        const allItems = orderedArchives(
                          archives.filter((a) => archiveGroup(a, groups) === g.id),
                        );
                        const items = allItems.filter(matches);
                        if (sort === 'recent')
                          items.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
                        if (sort === 'name')
                          items.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
                        const key = tab + ':' + g.id;
                        const isExpanded = !!expanded[key];
                        const visible = isExpanded ? items : items.slice(0, 6);
                        return (
                          <section
                            className="directory-section"
                            id={tab + '-category-' + i}
                            key={g.id}
                          >
                            <div className="directory-section-heading">
                              <h2>
                                <span className="gold-square" />
                                {c}
                                <span className="directory-count">
                                  {items.length}
                                  {needle ? ' / ' + allItems.length : ''}
                                </span>
                              </h2>
                              {managing && canManage && (
                                <div className="group-actions">
                                  <button
                                    disabled={busy || !items.length}
                                    onClick={() =>
                                      setSelected((ids) =>
                                        Array.from(new Set([...ids, ...items.map((a) => a.id)])),
                                      )
                                    }
                                  >
                                    选择本组
                                  </button>
                                  <button
                                    disabled={busy || i === 0}
                                    aria-label={'上移分组 ' + c}
                                    onClick={() => shiftGroup(i, -1)}
                                  >
                                    ↑
                                  </button>
                                  <button
                                    disabled={busy || i === groups.length - 1}
                                    aria-label={'下移分组 ' + c}
                                    onClick={() => shiftGroup(i, 1)}
                                  >
                                    ↓
                                  </button>
                                  <button disabled={busy} onClick={() => renameGroup(g)}>
                                    重命名
                                  </button>
                                  <button
                                    disabled={busy || g.id === '其他'}
                                    title={
                                      g.id === '其他' ? '保留此分组以接收未分组档案' : undefined
                                    }
                                    onClick={() => removeGroup(g)}
                                  >
                                    删除分组
                                  </button>
                                </div>
                              )}
                              {items.length > 6 && (
                                <button
                                  className="category-expand"
                                  aria-expanded={isExpanded}
                                  aria-controls={tab + '-cards-' + i}
                                  onClick={() => setExpanded((v) => ({ ...v, [key]: !v[key] }))}
                                >
                                  {isExpanded ? '收起' : '展开全部（' + items.length + '）'}
                                </button>
                              )}
                            </div>
                            {items.length === 0 ? (
                              <p className="directory-empty">暂无{c}档案</p>
                            ) : (
                              <div className="archive-cards" id={tab + '-cards-' + i}>
                                {visible.map((a, index) => (
                                  <article
                                    className={
                                      'archive-card ' +
                                      (selected.includes(a.id) ? 'is-selected' : '')
                                    }
                                    key={a.id}
                                  >
                                    {managing && canManage && (
                                      <label className="archive-select">
                                        <input
                                          type="checkbox"
                                          disabled={busy}
                                          checked={selected.includes(a.id)}
                                          onChange={(e) =>
                                            setSelected((ids) =>
                                              e.target.checked
                                                ? [...ids, a.id]
                                                : ids.filter((id) => id !== a.id),
                                            )
                                          }
                                        />
                                        选择此档案
                                      </label>
                                    )}
                                    <a
                                      className="archive-card-main"
                                      href={
                                        '/market/editor?scope=' +
                                        tab +
                                        '&id=' +
                                        encodeURIComponent(a.id)
                                      }
                                    >
                                      <div>
                                        <h3>{a.title}</h3>
                                        <p>
                                          {a.league || '未填写赛季'}
                                          <span>
                                            {' '}
                                            · {a.groups.reduce((n, g) => n + g.rows.length, 0)}{' '}
                                            条词条
                                          </span>
                                        </p>
                                        <small>
                                          {a.updatedAt
                                            ? '更新于 ' +
                                              new Date(a.updatedAt).toLocaleString('zh-CN')
                                            : '已保存'}
                                        </small>
                                      </div>
                                      <ChevronRight size={18} />
                                    </a>
                                    {officialTradeUrl(a.source) ? (
                                      <a
                                        className="archive-source-link"
                                        href={officialTradeUrl(a.source)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={'打开市集：' + a.title}
                                      >
                                        <ExternalLink size={13} /> 打开市集
                                      </a>
                                    ) : (
                                      <button
                                        className="archive-source-link"
                                        disabled
                                        title={a.linkError || '此档案没有有效的官方市集链接'}
                                      >
                                        {a.linkError ? '链接待补全' : '无原网址'}
                                      </button>
                                    )}
                                    {managing && (tab === 'local' || isAdmin) && (
                                      <div className="archive-card-actions">
                                        <button
                                          disabled={
                                            busy ||
                                            loading ||
                                            sort !== 'manual' ||
                                            !!needle ||
                                            index === 0
                                          }
                                          aria-label={'上移 ' + a.title}
                                          onClick={() => move(allItems, a, -1)}
                                        >
                                          ↑ 上移
                                        </button>
                                        <button
                                          disabled={
                                            busy ||
                                            loading ||
                                            sort !== 'manual' ||
                                            !!needle ||
                                            index === items.length - 1
                                          }
                                          aria-label={'下移 ' + a.title}
                                          onClick={() => move(allItems, a, 1)}
                                        >
                                          ↓ 下移
                                        </button>
                                        <button
                                          disabled={busy || loading}
                                          onClick={() => rename(a)}
                                        >
                                          重命名
                                        </button>
                                        <button
                                          disabled={busy || loading}
                                          onClick={() => duplicate(a)}
                                        >
                                          创建副本
                                        </button>
                                        <select
                                          aria-label={'移动档案 ' + a.title}
                                          disabled={busy || loading}
                                          value={g.id}
                                          onChange={(e) => moveToGroup([a.id], e.target.value)}
                                        >
                                          {groups.map((x) => (
                                            <option key={x.id} value={x.id}>
                                              {x.name}
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          className="archive-delete"
                                          disabled={busy || loading}
                                          onClick={() => remove(a)}
                                        >
                                          删除
                                        </button>
                                      </div>
                                    )}
                                  </article>
                                ))}
                              </div>
                            )}
                            {items.length > 6 && (
                              <button
                                className="category-expand category-expand-bottom"
                                aria-expanded={isExpanded}
                                aria-controls={tab + '-cards-' + i}
                                onClick={() => setExpanded((v) => ({ ...v, [key]: !v[key] }))}
                              >
                                {isExpanded ? '收起' : '已显示 6 / ' + items.length + ' · 展开全部'}
                              </button>
                            )}
                          </section>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </main>
    </>
  );
}
