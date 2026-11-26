"use client";

import type { CSSProperties } from "react";
import { COMPLETE, hasSupplier, statusLabel, statusPill, STEP_BY_NO } from "@/lib/catalog";
import { effectiveStatus, hasAlert, isLate, latestRounds } from "@/lib/logic";
import type { StyleDTO } from "@/lib/styles";
import { DateLine, PhotoField, type SubPatch } from "./Subitems";
import { CommitInput, pillStyle } from "./ui";

/** Steps shown as columns in each area view, in catalog order. */
export const AREA_VIEWS = {
  design: { label: "Design View", steps: [1, 2, 3, 4, 5, 6, 7, 8] },
  commercial: { label: "Commercial View", steps: [9, 10, 11, 12, 13, 14, 15, 16, 17] },
} as const;
export type AreaView = keyof typeof AREA_VIEWS;
export const STEP_COL_WIDTH = 220;

const small: CSSProperties = { fontSize: 11, fontWeight: 600, color: "#5a6075" };

function MoneyInput({ aria, value, disabled, onCommit }: { aria: string; value: string | null; disabled: boolean; onCommit: (v: string | null) => void }) {
  return (
    <span style={{ display: "flex", alignItems: "center", border: "1px solid #cfd3de", borderRadius: 6, background: disabled ? "#f6f7fa" : "#ffffff", height: 28, padding: "0 8px", gap: 2 }}>
      <span style={{ color: "#6b7086" }}>$</span>
      <CommitInput inputMode="decimal" disabled={disabled} aria-label={aria} value={value ?? ""} placeholder="0.00" onCommit={(v) => onCommit(v.trim() === "" ? null : v.trim())} style={{ fontSize: 13, width: "100%", border: 0, background: "transparent", color: "#1c2033", fontVariantNumeric: "tabular-nums" }} />
    </span>
  );
}

/** One cell per step: status, owner, then the step's dates and fields, stacked. */
function StepCell({ style, no, readOnly, users, suppliers, today, onPatch, onError }: {
  style: StyleDTO;
  no: number;
  readOnly: boolean;
  users: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
  today: string;
  onPatch: (subId: string, patch: SubPatch, optimistic?: boolean) => void;
  onError: (message: string) => void;
}) {
  const sub = latestRounds(style.subitems).get(no);
  if (!sub) return <span className="cell" />;
  const step = STEP_BY_NO[no];
  const status = effectiveStatus(sub);
  const alert = hasAlert(sub, true, today);
  const options = step.statuses.includes(status as never) ? step.statuses : [status, ...step.statuses];
  const pd = style.pdNumber;
  const aria = `${step.name}, ${pd}`;
  const patch = (x: SubPatch) => onPatch(sub.id, x);
  const f = (k: string) => (step.fields as string[]).includes(k);
  return (
    <span className="cell" style={{ overflow: "visible", whiteSpace: "normal", display: "flex", flexDirection: "column", gap: 4, padding: "8px 10px", alignSelf: "stretch", background: alert ? "#fdeced" : COMPLETE.has(status) ? "#eef9f2" : undefined, borderLeft: "1px solid #eceef3" }}>
      <select
        disabled={readOnly || !!step.auto}
        aria-label={`Status, ${aria}`}
        value={status}
        onChange={(e) => patch({ status: e.target.value })}
        style={{ ...pillStyle(statusPill(status, step)), cursor: readOnly || step.auto ? "default" : "pointer", padding: "0 6px", alignSelf: "flex-start", maxWidth: "100%", opacity: 1 }}
      >
        {options.map((o) => (
          <option key={o} value={o}>{statusLabel(o)}</option>
        ))}
      </select>
      <select className="osel" style={{ height: 28 }} disabled={readOnly} aria-label={`Owner, ${aria}`} value={sub.ownerId ?? ""} onChange={(e) => patch({ ownerId: e.target.value || null })}>
        <option value="">Owner —</option>
        {users.length ? users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>) : sub.ownerId ? <option value={sub.ownerId}>{sub.ownerName}</option> : null}
      </select>
      {step.dates === "DATE" ? <DateLine label="DATE" value={sub.date} disabled={readOnly} aria={`Date, ${aria}`} onChange={(v) => patch({ date: v })} /> : null}
      {step.dates === "RCR" ? (
        <span style={{ display: "flex", flexDirection: "column" }}>
          <DateLine label="REQ" value={sub.reqDate} disabled={readOnly} aria={`Requested date, ${aria}`} onChange={(v) => patch({ reqDate: v })} />
          <DateLine label="CONF" value={sub.confDate} late={isLate(sub, today)} dashed disabled={readOnly} aria={`Confirmed date, ${aria}`} onChange={(v) => patch({ confDate: v })} />
          <DateLine label="REAL" value={sub.realDate} dashed disabled={readOnly} aria={`Real date, ${aria}`} onChange={(v) => patch({ realDate: v })} />
        </span>
      ) : null}
      {f("targetPrice") ? <MoneyInput aria={`Target price for ${pd}`} value={sub.targetPrice} disabled={readOnly} onCommit={(v) => patch({ targetPrice: v })} /> : null}
      {f("price") ? <MoneyInput aria={`${step.name} for ${pd}`} value={sub.price} disabled={readOnly} onCommit={(v) => patch({ price: v })} /> : null}
      {hasSupplier(step) ? (
        <>
          <span style={small}>Supplier</span>
          <select className="osel" style={{ height: 28 }} disabled={readOnly} aria-label={`Supplier, ${aria}`} value={sub.supplierId ?? ""} onChange={(e) => patch({ supplierId: e.target.value || null })}>
            <option value="">—</option>
            {suppliers.length ? suppliers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>) : sub.supplierId ? <option value={sub.supplierId}>{sub.supplierName}</option> : null}
          </select>
          <span style={small}>{f("material") ? "Material 3 Desc." : "Leather / Color"}</span>
          <CommitInput className="fld" style={{ width: "100%", height: 28 }} maxLength={40} disabled={readOnly} aria-label={`Description, ${aria}`} value={sub.description ?? ""} onCommit={(v) => patch({ description: v.trim() || null })} />
        </>
      ) : null}
      {f("pairs") || f("tracking") ? (
        <span style={{ display: "grid", gridTemplateColumns: f("pairs") ? "56px 1fr" : "1fr", gap: 4 }}>
          {f("pairs") ? <span style={small}>Pairs</span> : null}
          {f("tracking") ? <span style={small}>Tracking#</span> : null}
          {f("pairs") ? (
            <CommitInput className="fld" style={{ width: "100%", height: 28, fontVariantNumeric: "tabular-nums" }} type="number" min={0} step={0.5} inputMode="decimal" disabled={readOnly} aria-label={`Pairs, ${aria}`} value={sub.pairs === null ? "" : String(sub.pairs)} onCommit={(v) => patch({ pairs: v.trim() === "" ? null : Number(v) })} />
          ) : null}
          {f("tracking") ? (
            <CommitInput className="fld" style={{ width: "100%", height: 28 }} maxLength={60} disabled={readOnly} aria-label={`Tracking number, ${aria}`} value={sub.trackingNumber ?? ""} onCommit={(v) => patch({ trackingNumber: v.trim() || null })} />
          ) : null}
        </span>
      ) : null}
      {f("photo") ? <PhotoField sub={sub} pd={pd} disabled={readOnly} onPatch={onPatch} onError={onError} /> : null}
    </span>
  );
}

export function AreaCells(props: {
  area: AreaView;
  style: StyleDTO;
  readOnly: boolean;
  users: { id: string; name: string }[];
  suppliers: { id: string; name: string }[];
  today: string;
  onPatch: (subId: string, patch: SubPatch, optimistic?: boolean) => void;
  onError: (message: string) => void;
}) {
  return (
    <>
      {AREA_VIEWS[props.area].steps.map((no) => (
        <StepCell key={no} no={no} {...props} />
      ))}
    </>
  );
}
