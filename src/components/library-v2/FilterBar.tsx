"use client";
// One compact panel instead of three wrapping rows of chips: format as a segmented control, category, language and
// provider as selects. It owns no data: the current value and the change handler come from the integrating page.
import s from "./theme.module.css";

export interface Option { value: string; label: string; count?: number }
export interface FilterDef { key: string; label: string; value: string; options: Option[] }

export default function FilterBar({ formatLabel, formats, format, selects, onChange }: {
  formatLabel: string; formats: Option[]; format: string; selects: FilterDef[]; onChange: (key: string, value: string) => void;
}) {
  const text = (o: Option) => (o.count === undefined ? o.label : `${o.label} (${o.count.toLocaleString("en-US")})`);
  return (
    <div className={s.filters}>
      <fieldset className={s.segment}>
        <legend className="sr-only">{formatLabel}</legend>
        {formats.map((f) => (
          <button key={f.value} type="button" className={s.chip} aria-pressed={format === f.value} disabled={f.count === 0} onClick={() => onChange("format", f.value)}>
            {text(f)}
          </button>
        ))}
      </fieldset>
      {selects.map((d) => (
        <label key={d.key} className={s.field}>
          {d.label}
          <select className={s.select} value={d.value} onChange={(e) => onChange(d.key, e.target.value)}>
            {d.options.map((o) => (
              <option key={o.value} value={o.value}>{text(o)}</option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
