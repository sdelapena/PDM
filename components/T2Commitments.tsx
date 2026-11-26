"use client";

import { COMPLETE, STEP_BY_NO, statusLabel, statusPill, stepTitle } from "@/lib/catalog";
import { effectiveStatus, hasAlert, isLate } from "@/lib/logic";
import type { StyleDTO } from "@/lib/styles";
import type { UserLite } from "./Panels";
import type { Sub, SubPatch } from "./Subitems";
import { CommitInput, pillStyle } from "./ui";

export interface Commitment {
  style: StyleDTO;
  sub: Sub;
  rounds: number;
}

/** Current-round subitems a T2 supplier is committed to: it is the Supplier, or one of its users is Owner. */
export function commitmentsFor(companyId: string, users: UserLite[], styles: StyleDTO[]): Commitment[] {
  const owners = new Set(users.filter((u) => u.companyId === companyId).map((u) => u.id));
  const out: Commitment[] = [];
  for (const style of styles) {
    if (style.cancelled) continue;
    const rounds = new Map<number, number>();
    for (const x of style.subitems) rounds.set(x.stepNo, Math.max(rounds.get(x.stepNo) ?? 0, x.round));
    for (const sub of style.subitems) {
      if ((sub.supplierId === companyId || (sub.ownerId && owners.has(sub.ownerId))) && sub.round === rounds.get(sub.stepNo)) out.push({ style, sub, rounds: rounds.get(sub.stepNo)! });
    }
  }
  return out.sort(
    (a, b) =>
      (a.sub.confDate ?? "9999").localeCompare(b.sub.confDate ?? "9999") ||
      a.style.factory.localeCompare(b.style.factory) ||
      a.style.pdNumber.localeCompare(b.style.pdNumber) ||
      a.sub.stepNo - b.sub.stepNo,
  );
}

const COLS = "130px 100px 150px 120px 140px 128px 128px 128px minmax(240px,1fr)";

function DateCell({ value, late, disabled, aria, onChange }: { value: string | null; late?: boolean; disabled: boolean; aria: string; onChange: (v: string | null) => void }) {
  return (
    <div className="cell" style={{ overflow: "visible" }}>
      <input type="date" className={"datefld" + (late ? " late" : "")} style={{ width: "100%" }} disabled={disabled} aria-label={aria} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />
    </div>
  );
}

export function T2Commitments({ rows, users, today, readOnly, onPatch }: { rows: Commitment[]; users: UserLite[]; today: string; readOnly: boolean; onPatch: (styleId: string, subId: string, patch: SubPatch) => void }) {
  const ownerName = new Map(users.map((u) => [u.id, u.name]));
  return (
    <div className="tablewrap">
      <div style={{ minWidth: 1240 }}>
        <div className="grid-row thead" style={{ gridTemplateColumns: COLS }}>
          <div className="cell">PD # / SKU</div>
          <div className="cell">Factory</div>
          <div className="cell">Subitem</div>
          <div className="cell">Owner</div>
          <div className="cell">Status</div>
          <div className="cell">REQ</div>
          <div className="cell">CONF</div>
          <div className="cell">REAL</div>
          <div className="cell">Leather / Color</div>
        </div>
        {rows.map(({ style, sub, rounds }) => {
          const step = STEP_BY_NO[sub.stepNo];
          const status = effectiveStatus(sub);
          const title = stepTitle(step, sub.round, rounds);
          const alert = hasAlert(sub, true, today);
          const options = step.statuses.includes(status as never) ? step.statuses : [status, ...step.statuses];
          const patch = (p: SubPatch) => onPatch(style.id, sub.id, p);
          const aria = `${title}, ${style.pdNumber}`;
          const hasText = step.fields.includes("leather") || step.fields.includes("material");
          return (
            <div key={sub.id} className="grid-row" style={{ gridTemplateColumns: COLS, borderBottom: "1px solid #eceef3", background: alert ? "#fdeced" : COMPLETE.has(status) ? "#eef9f2" : "#ffffff" }}>
              <div className="cell" style={{ fontWeight: 600 }} title={style.pdNumber}>{style.pdNumber}</div>
              <div className="cell">{style.factory}</div>
              <div className="cell" title={title}>{title}</div>
              <div className="cell" title={ownerName.get(sub.ownerId ?? "")}>{ownerName.get(sub.ownerId ?? "") ?? "—"}</div>
              <div className="cell">
                <select
                  disabled={readOnly || !!step.auto}
                  aria-label={`Status, ${aria}`}
                  value={status}
                  onChange={(e) => patch({ status: e.target.value })}
                  style={{ ...pillStyle(statusPill(status, step)), cursor: readOnly ? "default" : "pointer", padding: "0 6px", maxWidth: "100%", opacity: 1 }}
                >
                  {options.map((o) => (
                    <option key={o} value={o}>{statusLabel(o)}</option>
                  ))}
                </select>
              </div>
              {step.dates === "RCR" ? (
                <>
                  <DateCell value={sub.reqDate} disabled={readOnly} aria={`Requested date, ${aria}`} onChange={(v) => patch({ reqDate: v })} />
                  <DateCell value={sub.confDate} late={isLate(sub, today)} disabled={readOnly} aria={`Confirmed date, ${aria}`} onChange={(v) => patch({ confDate: v })} />
                  <DateCell value={sub.realDate} disabled={readOnly} aria={`Real date, ${aria}`} onChange={(v) => patch({ realDate: v })} />
                </>
              ) : step.dates === "DATE" ? (
                <>
                  <div className="cell" style={{ color: "#5a6075" }}>DATE</div>
                  <DateCell value={sub.date} disabled={readOnly} aria={`Date, ${aria}`} onChange={(v) => patch({ date: v })} />
                  <div className="cell" />
                </>
              ) : (
                <>
                  <div className="cell" />
                  <div className="cell" />
                  <div className="cell" />
                </>
              )}
              <div className="cell" style={{ overflow: "visible" }}>
                {hasText ? (
                  <CommitInput className="fld" style={{ width: "100%" }} maxLength={40} disabled={readOnly} aria-label={`Description, ${aria}`} value={sub.description ?? ""} onCommit={(v) => patch({ description: v.trim() || null })} />
                ) : (
                  <span style={{ color: "#6b7086" }}>—</span>
                )}
              </div>
            </div>
          );
        })}
        {rows.length === 0 ? <div style={{ padding: 32, textAlign: "center", fontSize: 14, color: "#5a6075" }}>No commitments assigned to this supplier&#39;s users.</div> : null}
      </div>
    </div>
  );
}
