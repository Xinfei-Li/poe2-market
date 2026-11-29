import { filterDefinition } from '../../data/filter-definitions';
import type { Row } from '../../lib/archive-data';
import { displayOption } from '../../lib/archive-form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
export default function BasicFilterRow({
  row,
  editing,
  disabled,
  onChange,
  onCopy,
}: {
  row: Row;
  editing: boolean;
  disabled: boolean;
  onChange: (row: Row) => void;
  onCopy: (text: string) => void;
}) {
  const def = filterDefinition(row.text),
    price = row.text === 'Buyout Price';
  const optionOnly = !!def?.option && !def.minMax;
  const change = (key: 'min' | 'max' | 'option', value: string) =>
    onChange({ ...row, [key]: value, ...(optionOnly || def?.input ? { max: '' } : {}) });
  const numberField = (key: 'min' | 'max') =>
    editing ? (
      <input
        className="value-input"
        inputMode="decimal"
        aria-label={row.text + ' ' + key}
        placeholder={key.toUpperCase()}
        value={row[key]}
        disabled={disabled}
        onChange={(e) => change(key, e.target.value)}
      />
    ) : (
      <button type="button" className="copy-value" onClick={() => onCopy(row[key])}>
        {row[key] || <span className="placeholder">{key.toUpperCase()}</span>}
      </button>
    );
  const select = () => {
    const choices = def!.option!.options;
    const stored = price ? (row.option ?? '') : row.min;
    const label = price
      ? (choices.find((o) => (o.id ?? '') === stored)?.text ?? stored)
      : displayOption(row.text, stored);
    const chosen =
      choices.find((o) => o.text === label || (o.id !== null && o.id === stored)) ??
      (stored === '' ? choices.find((o) => o.id === null) : undefined);
    const code = chosen?.id ?? (chosen ? '' : stored);
    const text = chosen?.text ?? label;
    if (!editing)
      return (
        <button
          type="button"
          className="filter-select-copy"
          title={'复制 ' + text}
          onClick={() => onCopy(text)}
        >
          <span>{text}</span>
          <span className="filter-caret">▾</span>
        </button>
      );
    return (
      <Select
        value={code || '__default__'}
        disabled={disabled}
        onValueChange={(v) => {
          const id = v === '__default__' ? '' : v;
          const o = choices.find((c) => (c.id ?? '') === id);
          change(price ? 'option' : 'min', price ? id : (o?.text ?? id));
        }}
      >
        <SelectTrigger
          className="filter-option-trigger"
          aria-label={price ? 'Buyout Price Currency' : row.text}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="filter-option-menu" position="popper" align="end">
          {!chosen && stored && <SelectItem value={stored}>{label}</SelectItem>}
          {choices.map((o) => (
            <SelectItem key={o.id ?? '__default__'} value={o.id ?? '__default__'}>
              {o.text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  };
  return (
    <div
      className={
        'basic-row ' +
        (def?.fullSpan ? 'filter-full ' : '') +
        (def?.halfSpan ? 'filter-half ' : '') +
        (price ? 'filter-price ' : '') +
        (!row.enabled ? 'disabled-row' : '')
      }
    >
      <button
        className="basic-label"
        type="button"
        title={'复制 ' + row.text}
        onClick={() => onCopy(row.text)}
      >
        {row.text}
      </button>
      <div
        className={
          'basic-values ' +
          (optionOnly || def?.input ? 'single-value ' : '') +
          (price ? 'price-values' : '')
        }
      >
        {def?.option && select()}
        {def?.input ? (
          editing ? (
            <input
              className="value-input filter-account"
              aria-label={row.text}
              placeholder={def.input.placeholder}
              value={row.min}
              maxLength={200}
              disabled={disabled}
              onChange={(e) => change('min', e.target.value)}
            />
          ) : (
            <button
              type="button"
              className="copy-value filter-account"
              onClick={() => onCopy(row.min)}
            >
              {row.min || <span className="placeholder">{def.input.placeholder}</span>}
            </button>
          )
        ) : (
          !optionOnly && (
            <>
              {numberField('min')}
              {numberField('max')}
            </>
          )
        )}
      </div>
    </div>
  );
}
