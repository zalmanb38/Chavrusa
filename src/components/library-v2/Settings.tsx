"use client";
// Presentation of three settings: a searchable time zone combobox (ARIA 1.2 pattern) and two radio groups. Controlled:
// the value and saving stay with the integrating form.
import { useId, useMemo, useState } from "react";
import s from "./theme.module.css";

export interface Zone { id: string; city: string; offset: string }

export function TimeZoneSelect({ label, placeholder, none, zones, value, onChange }: {
  label: string; placeholder: string; none: string; zones: Zone[]; value: string; onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const id = useId();
  const current = zones.find((z) => z.id === value);
  const hits = useMemo(() => {
    const n = q.trim().toLowerCase().replace(/\s+/g, "_");
    return (n ? zones.filter((z) => z.id.toLowerCase().includes(n) || z.offset.toLowerCase().includes(n)) : zones).slice(0, 60);
  }, [q, zones]);
  const pick = (z: Zone) => { onChange(z.id); setOpen(false); setQ(""); };
  const move = (to: number) => {
    const next = Math.max(0, Math.min(hits.length - 1, to));
    setAt(next);
    requestAnimationFrame(() => document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" }));
  };
  return (
    <div className={s.combo}>
      <label htmlFor={id} className={s.legend} style={{ display: "block" }}>{label}</label>
      <input
        id={id} className={s.filterInput} style={{ maxWidth: "none", width: "100%" }} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={open && hits[at] ? `${id}-${at}` : undefined} placeholder={placeholder}
        value={open ? q : current ? `${current.city} (${current.offset})` : ""}
        onFocus={() => { setOpen(true); setAt(0); }} onBlur={() => { setOpen(false); setQ(""); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); if (open) move(at + 1); else setOpen(true); }
          else if (e.key === "ArrowUp") { e.preventDefault(); move(at - 1); }
          else if (e.key === "Enter" && open && hits[at]) { e.preventDefault(); pick(hits[at]); }
          else if (e.key === "Escape") { setOpen(false); setQ(""); }
        }}
      />
      {open ? (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className={s.listbox}>
          {hits.length === 0 ? <li className={s.note} style={{ padding: "0 .7rem" }}>{none}</li> : null}
          {hits.map((z, i) => (
            <li key={z.id} id={`${id}-${i}`} role="option" aria-selected={z.id === value} data-active={i === at} className={s.option}
              onMouseDown={(e) => { e.preventDefault(); pick(z); }} onMouseEnter={() => setAt(i)}>
              <bdi>{z.city}</bdi><span className={s.offset} dir="ltr">{z.offset}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Choice({ legend, name, value, options, onChange }: {
  legend: string; name: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void;
}) {
  return (
    <fieldset className={s.fieldset}>
      <legend className={s.legend}>{legend}</legend>
      <div style={{ display: "flex", flexWrap: "wrap", gap: ".35rem" }}>
        {options.map((o) => (
          <label key={o.value} className={s.chip} data-checked={value === o.value}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
