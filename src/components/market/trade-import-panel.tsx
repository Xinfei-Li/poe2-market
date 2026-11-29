import { useState } from 'react';
import { fallbackDictionary } from '../../data/trade-dictionary';
import type { Archive } from '../../lib/archive-data';
import { convertTradeQuery, decodeTradeInput } from '../../lib/trade-import';
export default function TradeImportPanel({
  onImport,
  onClose,
}: {
  onImport: (a: Archive) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run() {
    setBusy(true);
    setError('');
    try {
      const decoded = await decodeTradeInput(input);
      const { archive } = convertTradeQuery(
        decoded.data,
        decoded.source,
        decoded.league,
        fallbackDictionary,
      );
      onImport(archive);
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败，请检查链接。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="trade-import-panel" aria-label="导入市集搜索">
      <h2>IMPORT TRADE SEARCH · 导入市集链接</h2>
      <p>
        粘贴包含 H4sI 的完整搜索链接，或搜索条件
        JSON。导入到当前档案的筛选表单，保存后生效；访客导入公共档案时会创建本地副本。
      </p>
      <label htmlFor="trade-input">市集链接 / JSON</label>
      <textarea
        id="trade-input"
        value={input}
        disabled={busy}
        onChange={(e) => setInput(e.target.value)}
        placeholder="https://www.pathofexile.com/trade2/search/poe2/…/H4sI…"
      />
      <p>使用内置官方词条表匹配，无需请求官方接口。短链接暂不支持；新词条未收录时会保留编号。</p>
      {error && (
        <p role="alert" className="error-banner">
          {error}
        </p>
      )}
      <div>
        <button disabled={busy || !input.trim()} onClick={() => void run()}>
          {busy ? '正在解析并匹配词条…' : '导入当前档案'}
        </button>
        <button disabled={busy} onClick={onClose}>
          关闭
        </button>
      </div>
    </section>
  );
}
