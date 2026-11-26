"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { api } from "./ui";

export interface ViewItem {
  label: string;
  checked?: boolean;
  role: "menuitem" | "menuitemcheckbox" | "menuitemradio";
  onClick: () => void;
  /** Draws a separator line above this item. */
  dividerBefore?: boolean;
}

function useDismiss(open: boolean, close: () => void, ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, close, ref]);
}

export interface SearchBox {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder: string;
}

function ViewMenu({ items, label }: { items: ViewItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(open, close, ref);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="tbtn btn-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 8 }} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="true">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" fill="none" stroke="#1c2033" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="8" cy="8" r="2" fill="none" stroke="#1c2033" strokeWidth="1.5" />
        </svg>
        {label}
      </button>
      {open ? (
        <div role="menu" className="menu" style={{ position: "absolute", right: 0, top: 52 }}>
          {items.map((v) => [
            v.dividerBefore ? <div key={`${v.label}-sep`} className="menusep" /> : null,
            <button
              key={v.label}
              role={v.role}
              aria-checked={v.role === "menuitem" ? undefined : !!v.checked}
              className="menuitem"
              onClick={() => {
                if (v.role !== "menuitemcheckbox") close();
                v.onClick();
              }}
            >
              {(v.checked ? "✓ " : "") + v.label}
            </button>,
          ])}
        </div>
      ) : null}
    </div>
  );
}

export function Shell({
  heading,
  userName,
  admin,
  onAdd,
  viewItems,
  viewLabel = "View",
  search,
  showHome = true,
  children,
}: {
  heading: string;
  userName: string;
  admin?: boolean;
  onAdd?: () => void;
  viewItems?: ViewItem[];
  viewLabel?: string;
  search?: SearchBox;
  showHome?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(open, close, ref);

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    // Full reload so no data from the previous session stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/login";
  }

  return (
    <div className="page">
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 16 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5a6075" }}>PDM · Product Development Manager</div>
          <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700, letterSpacing: "-0.01em" }}>{heading}</h1>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {search ? (
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ position: "absolute", left: 12 }}>
                <circle cx="7" cy="7" r="4.5" fill="none" stroke="#6b7086" strokeWidth="1.6" />
                <path d="M10.5 10.5L14 14" stroke="#6b7086" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                aria-label={search.label}
                value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                placeholder={search.placeholder}
                className="inp"
                style={{ width: 300, maxWidth: "calc(100vw - 32px)", paddingLeft: 36 }}
              />
            </div>
          ) : null}
          {onAdd ? (
            <button className="tbtn btn-primary" onClick={onAdd}>
              + Add style
            </button>
          ) : null}
          {viewItems ? <ViewMenu items={viewItems} label={viewLabel} /> : null}
          <div ref={ref} style={{ position: "relative" }}>
            <button className="tbtn btn-secondary" style={{ display: "inline-flex", alignItems: "center", gap: 8 }} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="true">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M2 4h12M2 8h12M2 12h12" fill="none" stroke="#1c2033" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              Menu
            </button>
            {open ? (
              <div role="menu" className="menu" style={{ position: "absolute", right: 0, top: 52 }}>
                <div style={{ fontSize: 12, color: "#5a6075", padding: "6px 12px 8px" }}>
                  Signed in as <strong style={{ color: "#1c2033" }}>{userName}</strong>
                </div>
                <div className="menusep" />
                {showHome ? (
                  <Link role="menuitem" className="menuitem" style={{ textDecoration: "none" }} href="/" onClick={close}>
                    Home
                  </Link>
                ) : null}
                {admin ? (
                  <>
                    <div className="menusep" />
                    <div className="menuhead">Management</div>
                    {[
                      ["User Management", "/management/users"],
                      ["T1 Management", "/management/t1"],
                      ["T2 Management", "/management/t2"],
                    ].map(([label, href]) => (
                      <Link key={href} role="menuitem" className="menuitem" style={{ textDecoration: "none" }} href={href} onClick={close}>
                        {label}
                      </Link>
                    ))}
                  </>
                ) : null}
                <div className="menusep" />
                <button role="menuitem" className="menuitem" onClick={signOut}>
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}
