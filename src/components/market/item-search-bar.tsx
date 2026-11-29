import type { Archive } from '../../lib/archive-data';
import { readItemSearch } from '../../lib/item-search';
export default function ItemSearchBar({
  archive,
  editing,
  disabled,
  onChange,
  onCopy,
}: {
  archive: Archive;
  editing: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onCopy: (text: string) => void;
}) {
  const { display } = readItemSearch(archive);
  return (
    <div className="item-search-strip">
      <div className="item-search-control">
        {editing ? (
          <input
            className="item-search-display item-search-input"
            aria-label="物品搜索"
            placeholder="Search Items…"
            value={display}
            maxLength={600}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <button
            type="button"
            className={'item-search-display ' + (!display ? 'is-empty' : '')}
            disabled={disabled}
            title="点击复制物品搜索文字"
            onClick={() => display && onCopy(display)}
          >
            {display || 'Search Items…'}
          </button>
        )}
      </div>
      <span className="item-search-league" title={archive.league}>
        {archive.league || '未填写赛季'}
      </span>
    </div>
  );
}
