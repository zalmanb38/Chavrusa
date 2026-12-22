"use client";
// Preview-only wiring with synthetic state. Not part of the integration patch.
import { useEffect, useState } from "react";
import FilterBar, { type Option } from "@/components/library-v2/FilterBar";
import { ResourceRows, type Row } from "@/components/library-v2/ResourceRows";
import { Choice, TimeZoneSelect, type Zone } from "@/components/library-v2/Settings";
import s from "@/components/library-v2/theme.module.css";

export function ResourcesDemo({ items, categories, providers, languages, l }: {
  items: (Row & { format: string; category: string })[]; categories: Option[]; providers: Option[]; languages: Option[]; l: Record<string, string>;
}) {
  const [f, setF] = useState({ format: "all", category: "", provider: "", language: "" });
  const [limit, setLimit] = useState(24);
  const match = (i: (typeof items)[number], skip?: string) =>
    (skip === "format" || f.format === "all" || i.format === f.format) && (!f.category || i.category === f.category) &&
    (!f.provider || i.provider === f.provider) && (!f.language || i.langs.includes(f.language));
  const hits = items.filter((i) => match(i));
  const count = (format: string) => items.filter((i) => match(i, "format") && (format === "all" || i.format === format)).length;
  const all = { value: "", label: l.all };
  return (
    <>
      <FilterBar formatLabel={l.format} format={f.format} onChange={(k, v) => { setF({ ...f, [k]: v }); setLimit(24); }}
        formats={[["all", l.all], ["text", l.read], ["audio", l.listen], ["video", l.watch]].map(([value, label]) => ({ value, label, count: count(value) }))}
        selects={[
          { key: "category", label: l.category, value: f.category, options: [all, ...categories] },
          { key: "language", label: l.language, value: f.language, options: [all, ...languages] },
          { key: "provider", label: l.provider, value: f.provider, options: [all, ...providers] },
        ]} />
      <p className={s.note} role="status">{l.results.replace("{n}", hits.length.toLocaleString("en-US"))}</p>
      <ResourceRows rows={hits.slice(0, limit)} labels={{ open: (t) => `${l.open}: ${t}`, save: (t) => `${l.save}: ${t}` }} />
      {hits.length > limit ? <button type="button" className={s.more} onClick={() => setLimit(limit + 24)}>{l.more}</button> : null}
    </>
  );
}

const offsetOf = (zone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? "";

export function SettingsDemo({ l }: { l: Record<string, string> }) {
  const [zones, setZones] = useState<Zone[]>([]);
  const [tz, setTz] = useState("Asia/Jerusalem");
  const [cal, setCal] = useState("israel");
  const [week, setWeek] = useState("sunday");
  // Built after mount so server and browser time zone tables cannot disagree.
  useEffect(() => setZones(Intl.supportedValuesOf("timeZone").map((id) => ({ id, city: id.replace(/_/g, " ").split("/").reverse().join(", "), offset: offsetOf(id) }))), []);
  return (
    <div className={s.panel} style={{ maxWidth: "34rem", marginTop: ".9rem" }}>
      <div style={{ marginBottom: "1rem" }}><TimeZoneSelect label={l.zone} placeholder={l.zoneSearch} none={l.none} zones={zones} value={tz} onChange={setTz} /></div>
      <Choice legend={l.calendar} name="cal" value={cal} onChange={setCal} options={[{ value: "israel", label: l.israel }, { value: "diaspora", label: l.diaspora }]} />
      <Choice legend={l.week} name="week" value={week} onChange={setWeek} options={[{ value: "sunday", label: l.sunday }, { value: "monday", label: l.monday }]} />
    </div>
  );
}
