import { useId, useMemo, useState } from 'react';
import { fallbackDictionary } from '../../data/trade-dictionary';
import type { Row } from '../../lib/archive-data';
import { statMatchesTag } from '../../lib/trade-export';
const entries = Object.entries(fallbackDictionary);
export default function StatTextEditor({
  row,
  disabled,
  onChange,
}: {
  row: Row;
  disabled: boolean;
  onChange: (value: Row) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => {
    const q = row.text.trim().toLowerCase();
    if (q.length < 2) return [];
    return entries
      .filter(
        ([key, text]) =>
          statMatchesTag(key, row.tag || 'none') &&
          (text.toLowerCase().includes(q) || key.includes(q)),
      )
      .slice(0, 15);
  }, [row.text, row.tag]);
  function select(index: number) {
    const choice = matches[index];
    if (!choice) return;
    onChange({
      ...row,
      text: choice[1],
      statId: choice[0],
      tradeRef: row.statId === choice[0] ? row.tradeRef : undefined,
    });
    setOpen(false);
  }
  return (
    <div className="stat-autocomplete">
      <input
        className="text-input"
        role="combobox"
        aria-label="词条（输入并选择官方词条）"
        aria-expanded={open && matches.length > 0}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? id + '-' + active : undefined}
        disabled={disabled}
        value={row.text}
        placeholder="输入词条文字并选择建议"
        title={row.statId || '尚未选择官方词条'}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          onChange({ ...row, text: e.target.value, statId: undefined, tradeRef: undefined });
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((n) => Math.min(n + 1, matches.length - 1));
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((n) => Math.max(0, n - 1));
          }
          if (e.key === 'Enter' && open && matches.length) {
            e.preventDefault();
            select(Math.max(active, 0));
          }
        }}
      />
      {open && matches.length > 0 && (
        <div id={id} role="listbox" className="stat-suggestions">
          {matches.map(([key, text], i) => (
            <div
              role="option"
              id={id + '-' + i}
              key={key}
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(i)}
            >
              <span>{text}</span>
              <small>{key}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
