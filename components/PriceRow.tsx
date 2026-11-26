"use client";

import { FINAL_PRICE_STEP, PROTO_PRICE_STEP, STEP_BY_NO, statusLabel, statusPill } from "@/lib/catalog";
import { effectiveStatus, latestRounds } from "@/lib/logic";
import type { StyleDTO } from "@/lib/styles";
import type { SubPatch } from "./Subitems";
import { CommitInput, pillStyle } from "./ui";

export const TARGET_PRICE_STEP = 2;
export const CONFIRMED_PRICE_STEP = 19;
export const PRICE_COLUMNS = [
  { step: TARGET_PRICE_STEP, label: "Target Price", field: "targetPrice" as const },
  { step: PROTO_PRICE_STEP, label: "Proto Price", field: "price" as const },
  { step: FINAL_PRICE_STEP, label: "Final Price", field: "price" as const },
  { step: CONFIRMED_PRICE_STEP, label: "Confirmed Price", field: "price" as const },
];

/** The four price cells of a style: amount on top, its status below. */
export function PriceCells({ style, readOnly, onPatch }: { style: StyleDTO; readOnly: boolean; onPatch: (subId: string, patch: SubPatch) => void }) {
  const latest = latestRounds(style.subitems);
  return (
    <>
      {PRICE_COLUMNS.map(({ step: no, label, field }) => {
        const sub = latest.get(no);
        if (!sub) return <span key={no} className="cell" />;
        const step = STEP_BY_NO[no];
        const status = effectiveStatus(sub);
        const value = field === "targetPrice" ? sub.targetPrice : sub.price;
        const options = step.statuses.includes(status as never) ? step.statuses : [status, ...step.statuses];
        return (
          <span key={no} className="cell" style={{ overflow: "visible", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4, padding: "6px 12px" }}>
            <span style={{ display: "inline-flex", alignItems: "center", border: "1px solid #cfd3de", borderRadius: 6, background: readOnly ? "#f6f7fa" : "#ffffff", height: 30, padding: "0 8px", gap: 2 }}>
              <span style={{ color: "#6b7086" }}>$</span>
              <CommitInput
                inputMode="decimal"
                disabled={readOnly}
                aria-label={`${label} for ${style.pdNumber}`}
                value={value ?? ""}
                placeholder="0.00"
                onCommit={(v) => onPatch(sub.id, { [field]: v.trim() === "" ? null : v.trim() })}
                style={{ fontSize: 13, width: 72, border: 0, background: "transparent", color: "#1c2033", fontVariantNumeric: "tabular-nums" }}
              />
            </span>
            <select
              disabled={readOnly || !!step.auto}
              aria-label={`${label} status for ${style.pdNumber}`}
              value={status}
              onChange={(e) => onPatch(sub.id, { status: e.target.value })}
              style={{ ...pillStyle(statusPill(status, step)), height: 22, fontSize: 11, cursor: readOnly || step.auto ? "default" : "pointer", padding: "0 6px", opacity: 1 }}
            >
              {options.map((o) => (
                <option key={o} value={o}>{statusLabel(o)}</option>
              ))}
            </select>
          </span>
        );
      })}
    </>
  );
}
