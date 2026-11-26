"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SECTIONS, STEP_BY_NO } from "@/lib/catalog";
import { SECTION_STATE_UI, sectionStates, STYLE_STATUS_UI, styleStatus, todayISO, type StyleStatus } from "@/lib/logic";
import type { StyleDTO } from "@/lib/styles";
import { DiscussionPanel, HistoryPanel, Legend, NotificationsPanel, StyleForm, type UserLite } from "./Panels";
import { Shell, type ViewItem } from "./Shell";
import { Subitems, type SubPatch } from "./Subitems";
import { commitmentsFor, T2Commitments } from "./T2Commitments";
import { PRICE_COLUMNS, PriceCells } from "./PriceRow";
import { AREA_VIEWS, AreaCells, STEP_COL_WIDTH, type AreaView } from "./SectionView";

type BoardView = "standard" | "price" | AreaView;
const VIEW_LABELS: Record<BoardView, string> = { standard: "Standard View", price: "Price View", design: AREA_VIEWS.design.label, commercial: AREA_VIEWS.commercial.label };
import { commitmentMatches, searchStyles } from "@/lib/search";
import { api, ConfirmDialog, pillStyle, Toast } from "./ui";

interface BoardData {
  me: { id: string; name: string; type: string };
  perms: { admin: boolean; edit: boolean; manageStyles: boolean };
  factories: { id: string; name: string }[];
  users: UserLite[];
  t2Companies: { id: string; name: string }[];
  unread: Record<string, number>;
  styles: StyleDTO[];
}

type Panel = { kind: "add" } | { kind: "duplicate" | "edit" | "discussion" | "notifications" | "history"; styleId: string };

const GROUP_COLORS = ["#2f5fd0", "#7a3fc9", "#0f8a8a", "#c2620a", "#3d4a63"];

function sortStyles(list: StyleDTO[]): StyleDTO[] {
  return [...list].sort((a, b) => a.collection.localeCompare(b.collection) || a.pdNumber.localeCompare(b.pdNumber));
}

export function Board() {
  const [data, setData] = useState<BoardData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("ALL");
  const [query, setQuery] = useState("");
  const [t2MenuOpen, setT2MenuOpen] = useState(false);
  const t2MenuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [hideFinalized, setHideFinalized] = useState(false);
  const [showPics, setShowPics] = useState(false);
  const [boardView, setBoardView] = useState<BoardView>("standard");
  const priceView = boardView === "price";
  const area: AreaView | null = boardView === "design" || boardView === "commercial" ? boardView : null;
  const [rowMenu, setRowMenu] = useState<{ id: string; right: number; top?: number; bottom?: number } | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "cancel" | "delete"; styleId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [legend, setLegend] = useState(false);
  const [toast, setToast] = useState("");
  const [today] = useState(() => todayISO());
  const menuRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => api<BoardData>("/api/board").then((d) => { setData(d); setLoadError(""); }).catch((e) => setLoadError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!rowMenu) return;
    const close = () => setRowMenu(null);
    const away = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && close();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [rowMenu]);

  useEffect(() => {
    if (!t2MenuOpen) return;
    const away = (e: MouseEvent) => t2MenuRef.current && !t2MenuRef.current.contains(e.target as Node) && setT2MenuOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setT2MenuOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [t2MenuOpen]);

  const replaceStyle = useCallback((s: StyleDTO) => {
    setData((d) => d && { ...d, styles: d.styles.some((x) => x.id === s.id) ? d.styles.map((x) => (x.id === s.id ? s : x)) : sortStyles([...d.styles, s]) });
  }, []);

  const patchSub = useCallback(
    (styleId: string, subId: string, patch: SubPatch, optimistic = true) => {
      if (optimistic) {
        setData((d) => d && { ...d, styles: d.styles.map((s) => (s.id !== styleId ? s : { ...s, subitems: s.subitems.map((x) => (x.id === subId ? { ...x, ...patch } : x)) })) });
      }
      api<StyleDTO>(`/api/subitems/${subId}`, { method: "PATCH", json: patch })
        .then(replaceStyle)
        .catch((e) => {
          setToast(e.message);
          load();
        });
    },
    [replaceStyle, load],
  );

  const panelStyleId = panel && panel.kind !== "add" ? panel.styleId : null;
  const panelIdRef = useRef(panelStyleId);
  useEffect(() => {
    panelIdRef.current = panelStyleId;
  }, [panelStyleId]);
  const setCount = useCallback((key: "messages" | "subscribers", n: number) => {
    const id = panelIdRef.current;
    setData((d) => d && { ...d, styles: d.styles.map((s) => (s.id === id && s[key] !== n ? { ...s, [key]: n } : s)) });
  }, []);
  const onMessages = useCallback((n: number) => setCount("messages", n), [setCount]);
  const onSubscribers = useCallback((n: number) => setCount("subscribers", n), [setCount]);
  const clearToast = useCallback(() => setToast(""), []);
  const openDiscussion = (styleId: string) => {
    setPanel({ kind: "discussion", styleId });
    setData((d) => d && (d.unread[styleId] ? { ...d, unread: { ...d.unread, [styleId]: 0 } } : d));
  };

  const view = useMemo(() => {
    if (!data) return null;
    const rows = data.styles.map((s) => {
      const status = styleStatus(s.subitems, s.cancelled, today);
      return { s, status, sections: sectionStates(s.subitems, today) };
    });
    const search = searchStyles(data.styles, query);
    // With a search, counts and lists only include matching styles.
    const matching = search ? rows.filter((r) => search.styles.has(r.s.id)) : rows;
    const visible = matching.filter((r) => !hideFinalized || r.status !== "FINALIZED");
    return { rows, matching, visible, search };
  }, [data, today, hideFinalized, query]);

  if (!data || !view) {
    return (
      <Shell heading="Justin" userName="…">
        <div className="card" style={{ padding: 32, textAlign: "center", fontSize: 14, color: "#5a6075" }}>
          {loadError || "Loading…"}
        </div>
      </Shell>
    );
  }

  const { me, perms, factories } = data;
  // T1 users only get their own factory tab.
  const single = me.type === "T1";
  const ownerName = new Map(data.users.map((u) => [u.id, u.name]));
  const t2Tabs = perms.edit
    ? data.t2Companies.map((c) => ({
        id: `T2:${c.id}`,
        name: c.name,
        rows: commitmentsFor(c.id, data.users, data.styles).filter((x) => commitmentMatches(x, ownerName.get(x.sub.ownerId ?? ""), query)),
      }))
    : [];
  const activeT2 = t2Tabs.find((t) => t.id === tab);
  const activeTab = single ? (factories[0]?.id ?? "") : activeT2 || factories.some((f) => f.id === tab) ? tab : "ALL";
  const tabs = [...(single ? [] : [{ id: "ALL", name: "All" }]), ...factories];
  const groups = factories
    .filter((f) => activeTab === "ALL" || f.id === activeTab)
    .map((f) => ({
      factory: f,
      color: GROUP_COLORS[factories.indexOf(f) % GROUP_COLORS.length],
      total: view.matching.filter((r) => r.s.factoryId === f.id).length,
      risk: view.matching.filter((r) => r.s.factoryId === f.id && r.status === "AT_RISK").length,
      rows: view.visible.filter((r) => r.s.factoryId === f.id),
    }))
    .filter((g) => g.rows.length > 0)
    .map((g) => {
      // Collections in alphabetical order; styles without one go last.
      const names = [...new Set(g.rows.map((r) => r.s.collection))].sort((a, b) => (a === "") !== (b === "") ? (a === "" ? 1 : -1) : a.localeCompare(b));
      return {
        ...g,
        collections: names.map((name) => {
          const all = view.matching.filter((r) => r.s.factoryId === g.factory.id && r.s.collection === name);
          return { key: `${g.factory.id}|${name}`, name, total: all.length, risk: all.filter((r) => r.status === "AT_RISK").length, rows: g.rows.filter((r) => r.s.collection === name) };
        }),
      };
    });
  const shown = groups.flatMap((g) => g.rows);
  const pic = showPics ? "66px " : "";
  const cols = area
    ? `${pic}130px 120px 150px 120px repeat(${AREA_VIEWS[area].steps.length}, ${STEP_COL_WIDTH}px)`
    : priceView
      ? `${pic}130px 120px 150px 130px 120px 140px 140px 140px 150px minmax(0,1fr)`
      : `44px ${pic}130px 130px 160px 140px 176px 120px 152px minmax(0,1fr)`;
  const tableWidth = area ? 520 + AREA_VIEWS[area].steps.length * STEP_COL_WIDTH : priceView ? 1220 : 1090;
  // In the wide area views the photo and PD # stay visible while scrolling sideways.
  const sticky = (left: number): React.CSSProperties | undefined => (area ? { position: "sticky", left, zIndex: 2, background: "inherit" } : undefined);
  const panelStyle = panelStyleId ? data.styles.find((s) => s.id === panelStyleId) : undefined;
  const confirmStyle = confirm ? data.styles.find((s) => s.id === confirm.styleId) : undefined;
  const menuStyle = rowMenu ? data.styles.find((s) => s.id === rowMenu.id) : undefined;

  const viewItems: ViewItem[] = [
    {
      label: "Expand all",
      role: "menuitem",
      onClick: () => {
        setCollapsedGroups(new Set());
        setOpen(new Set(shown.map((r) => r.s.id)));
      },
    },
    { label: "Hide Finalized", role: "menuitemcheckbox", checked: hideFinalized, onClick: () => setHideFinalized(!hideFinalized) },
    { label: "Collapse all", role: "menuitem", onClick: () => setOpen(new Set()) },
    { label: showPics ? "Without picture" : "With picture", role: "menuitem", onClick: () => setShowPics(!showPics) },
    ...(["standard", "price", "design", "commercial"] as BoardView[]).map((v, i) => ({
      label: VIEW_LABELS[v],
      role: "menuitemradio" as const,
      checked: boardView === v,
      dividerBefore: i === 0,
      onClick: () => setBoardView(v),
    })),
  ];

  function toggleGroup(key: string) {
    setCollapsedGroups((o) => {
      const n = new Set(o);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  }

  function toggle(id: string) {
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function openRowMenu(e: React.MouseEvent<HTMLButtonElement>, id: string) {
    e.stopPropagation();
    if (rowMenu?.id === id) return setRowMenu(null);
    const r = e.currentTarget.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - r.right);
    setRowMenu(window.innerHeight - r.bottom < 320 && r.top > 320 ? { id, right, bottom: window.innerHeight - r.top + 6 } : { id, right, top: r.bottom + 6 });
  }

  async function runConfirm() {
    if (!confirm) return;
    setBusy(true);
    try {
      if (confirm.kind === "cancel") replaceStyle(await api<StyleDTO>(`/api/styles/${confirm.styleId}/cancel`, { method: "POST" }));
      else {
        await api(`/api/styles/${confirm.styleId}`, { method: "DELETE" });
        setData((d) => d && { ...d, styles: d.styles.filter((s) => s.id !== confirm.styleId) });
        setPanel(null);
      }
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  const menuAction = (fn: () => void) => () => {
    setRowMenu(null);
    fn();
  };
  const count = (n: number) => <span style={{ fontSize: 12, fontWeight: 700, color: "#1d4fb8", fontVariantNumeric: "tabular-nums" }}>{n}</span>;
  const rowItem = { minHeight: 40 } as const;

  return (
    <Shell heading="Justin" userName={me.name} admin={perms.admin} onAdd={perms.manageStyles && factories.length ? () => setPanel({ kind: "add" }) : undefined}
      viewItems={viewItems}
      viewLabel={boardView === "standard" ? "View" : VIEW_LABELS[boardView]}
      search={{
        value: query,
        onChange: setQuery,
        label: activeT2 ? "Search commitments" : "Search styles",
        placeholder: activeT2 ? "Search PD #, factory, subitem, owner…" : "Search SKU, collection, leather, supplier…",
      }}
    >
      <div role="tablist" aria-label="Factories" style={{ display: "flex", flexWrap: "wrap", gap: 4, borderBottom: "1px solid #dcdfe8" }}>
        {tabs.map((t) => {
          const active = t.id === activeTab;
          const n = t.id === "ALL" ? view.matching.length : view.matching.filter((r) => r.s.factoryId === t.id).length;
          return (
            <button key={t.id} className="tab" role="tab" aria-selected={active} onClick={() => setTab(t.id)} style={active ? { color: "#1c2033", fontWeight: 700, boxShadow: "inset 0 -3px 0 #2f5fd0" } : { color: "#4a5068", fontWeight: 500 }}>
              {t.name}
              <span style={{ fontSize: 12, fontWeight: 600, padding: "2px 8px", borderRadius: 10, ...(active ? { background: "#2f5fd0", color: "#ffffff" } : { background: "#eceef3", color: "#4a5068" }) }}>{n}</span>
            </button>
          );
        })}
        {t2Tabs.length ? (
          <>
            <span aria-hidden="true" style={{ width: 1, alignSelf: "stretch", margin: "10px 8px", background: "#dcdfe8" }} />
            <div ref={t2MenuRef} style={{ position: "relative", display: "flex" }}>
              <button
                className="tab"
                role="tab"
                aria-selected={!!activeT2}
                aria-haspopup="true"
                aria-expanded={t2MenuOpen}
                onClick={() => setT2MenuOpen(!t2MenuOpen)}
                style={activeT2 ? { color: "#1c2033", fontWeight: 700, boxShadow: "inset 0 -3px 0 #0f8a8a" } : { color: "#4a5068", fontWeight: 500 }}
              >
                <span style={{ fontSize: 11, fontWeight: 700, color: "#0f8a8a" }}>T2</span>
                {activeT2 ? <>· {activeT2.name}<span style={{ fontSize: 12, fontWeight: 600, padding: "2px 8px", borderRadius: 10, background: "#0f8a8a", color: "#ffffff" }}>{activeT2.rows.length}</span></> : "Suppliers"}
                <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              {t2MenuOpen ? (
                <div role="menu" className="menu" style={{ position: "absolute", left: 0, top: 48, minWidth: 260, maxHeight: 420, overflowY: "auto" }}>
                  {t2Tabs.map((t) => (
                    <button
                      key={t.id}
                      role="menuitemradio"
                      aria-checked={t.id === activeTab}
                      className="menuitem"
                      style={{ minHeight: 40, color: t.rows.length ? "#1c2033" : "#6b7086", fontWeight: t.id === activeTab ? 700 : 400 }}
                      onClick={() => {
                        setTab(t.id);
                        setT2MenuOpen(false);
                      }}
                    >
                      {t.name}
                      <span style={{ fontSize: 12, fontWeight: 600, padding: "2px 8px", borderRadius: 10, background: t.rows.length ? "#d3eef1" : "#eceef3", color: t.rows.length ? "#0b4a52" : "#6b7086", fontVariantNumeric: "tabular-nums" }}>{t.rows.length}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>

      {activeT2 ? (
        <>
          <div style={{ fontSize: 14, color: "#4a5068" }}>
            Delivery commitments of <strong style={{ color: "#1c2033" }}>{activeT2.name}</strong>: current subitems it supplies or where one of its users is Owner, soonest confirmed date first.
          </div>
          <T2Commitments rows={activeT2.rows} users={data.users} today={today} readOnly={!perms.edit} onPatch={(styleId, subId, patch) => patchSub(styleId, subId, patch)} />
        </>
      ) : (
      <div className="tablewrap">
        <div style={{ minWidth: tableWidth + (showPics ? 66 : 0), width: area ? "max-content" : undefined }}>
          <div className="grid-row thead" style={{ gridTemplateColumns: cols }}>
            {priceView || area ? null : <div className="cell" />}
            {showPics ? <div className="cell" style={sticky(0)}>Photo</div> : null}
            <div className="cell" style={sticky(showPics ? 66 : 0)}>PD # / SKU</div>
            <div className="cell">Color</div>
            <div className="cell">Collection</div>
            <div className="cell">Line Builder</div>
            {priceView || area ? null : <div className="cell">Progress</div>}
            {area ? null : <div className="cell">Status</div>}
            {area
              ? AREA_VIEWS[area].steps.map((no) => <div key={no} className="cell" style={{ borderLeft: "1px solid #e3e6ee" }}>{STEP_BY_NO[no].name}</div>)
              : priceView
                ? PRICE_COLUMNS.map((c) => <div key={c.step} className="cell">{c.label}</div>)
                : <div className="cell" style={{ textAlign: "center" }}>Actions</div>}
          </div>

          {groups.map((g) => (
            <div key={g.factory.id}>
              {activeTab === "ALL" ? (
                <div style={{ background: "#fafbfd", minHeight: 48, display: "flex", alignItems: "center", gap: 12, padding: "0 16px", borderBottom: "1px solid #e6e8ef" }}>
                  <span style={{ fontSize: 16, fontWeight: 700, color: g.color }}>{g.factory.name}</span>
                  <span style={{ fontSize: 12, color: "#5a6075" }}>T1 · {g.total} styles · {g.risk} at risk</span>
                </div>
              ) : null}
              {g.collections.map((c) => {
                const collapsed = !view.search && collapsedGroups.has(c.key);
                return (
                <div key={c.key}>
                  <button
                    aria-expanded={!collapsed}
                    onClick={() => toggleGroup(c.key)}
                    style={{ width: "100%", border: 0, borderBottom: "1px solid #e6e8ef", background: "#f4f6fa", minHeight: 40, display: "flex", alignItems: "center", gap: 10, padding: "0 16px", cursor: "pointer", textAlign: "left" }}
                  >
                    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" style={{ flex: "none", transition: "transform .15s", transform: `rotate(${collapsed ? 0 : 90}deg)` }}>
                      <path d="M6 4l4 4-4 4" fill="none" stroke="#4a5068" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span style={{ fontSize: 13, fontWeight: 700, color: c.name ? "#1c2033" : "#5a6075" }}>{c.name || "No collection"}</span>
                    <span style={{ fontSize: 12, color: "#5a6075" }}>{c.total} styles · {c.risk} at risk</span>
                  </button>
                  {collapsed ? null : c.rows.map(({ s, status, sections }) => {
                const hits = view.search?.subitems.get(s.id);
                const isOpen = open.has(s.id) || !!hits;
                const ui = STYLE_STATUS_UI[status as StyleStatus];
                const rowBg = status === "FINALIZED" ? { background: "#eef9f2" } : status === "CANCELLED" ? { background: "#c9cdd6", color: "#2a2e3b" } : {};
                const photoCell = showPics ? (
                  <span className="cell" style={{ padding: "6px 8px", overflow: "visible", ...sticky(0) }}>
                    {s.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.photo} alt={`Photo of ${s.pdNumber}`} style={{ width: 50, height: 50, objectFit: "cover", borderRadius: 6, border: "1px solid #dfe2ea", display: "block" }} />
                    ) : (
                      <span style={{ width: 50, height: 50, boxSizing: "border-box", border: "1px dashed #c3c8d4", borderRadius: 6, background: "#f6f7fa", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true">
                          <rect x="2" y="3" width="12" height="10" rx="1.5" fill="none" stroke="#9aa0b2" strokeWidth="1.3" />
                          <circle cx="6" cy="6.5" r="1.2" fill="#9aa0b2" />
                          <path d="M3 12l3.5-3.5 2.5 2.5 2-2 2.5 2.5" fill="none" stroke="#9aa0b2" strokeWidth="1.3" strokeLinejoin="round" />
                        </svg>
                      </span>
                    )}
                  </span>
                ) : null;
                if (area) {
                  return (
                    <div key={s.id} className="grid-row" style={{ gridTemplateColumns: cols, alignItems: "stretch", borderBottom: "1px solid #e6e8ef", background: "#ffffff", ...rowBg }}>
                      {photoCell}
                      <span className="cell" style={{ fontWeight: 600, paddingTop: 12, boxShadow: "inset -1px 0 0 #e3e6ee", ...sticky(showPics ? 66 : 0) }} title={s.pdNumber}>{s.pdNumber}</span>
                      <span className="cell" style={{ paddingTop: 12 }} title={s.color}>{s.color}</span>
                      <span className="cell" style={{ paddingTop: 12 }} title={s.collection}>{s.collection}</span>
                      <span className="cell" style={{ paddingTop: 12 }}>{s.lineBuilderName ?? "—"}</span>
                      <AreaCells area={area} style={s} readOnly={!perms.edit} users={data.users} suppliers={data.t2Companies} today={today} onPatch={(subId, patch, optimistic) => patchSub(s.id, subId, patch, optimistic)} onError={setToast} />
                    </div>
                  );
                }
                if (priceView) {
                  return (
                    <div key={s.id} className="grid-row" style={{ gridTemplateColumns: cols, borderBottom: "1px solid #e6e8ef", background: "#ffffff", ...rowBg }}>
                      {photoCell}
                      <span className="cell" style={{ fontWeight: 600 }} title={s.pdNumber}>{s.pdNumber}</span>
                      <span className="cell" title={s.color}>{s.color}</span>
                      <span className="cell" title={s.collection}>{s.collection}</span>
                      <span className="cell">{s.lineBuilderName ?? "—"}</span>
                      <span className="cell"><span style={pillStyle(ui)}>{ui.label}</span></span>
                      <PriceCells style={s} readOnly={!perms.edit} onPatch={(subId, patch) => patchSub(s.id, subId, patch)} />
                    </div>
                  );
                }
                return (
                  <div key={s.id}>
                    <div className="rowbtn grid-row" style={{ gridTemplateColumns: cols, ...rowBg }} onClick={() => toggle(s.id)}>
                      <span className="cell" style={{ display: "flex", justifyContent: "center" }}>
                        <button aria-expanded={isOpen} aria-label={`${isOpen ? "Collapse" : "Expand"} ${s.pdNumber}`} onClick={(e) => { e.stopPropagation(); toggle(s.id); }} style={{ border: 0, background: "transparent", width: 32, height: 32, padding: 0, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", borderRadius: 6 }}>
                          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" style={{ flex: "none", transition: "transform .15s", transform: `rotate(${isOpen ? 90 : 0}deg)` }}>
                            <path d="M6 4l4 4-4 4" fill="none" stroke="#4a5068" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </button>
                      </span>
                      {photoCell}
                      <span className="cell" style={{ fontWeight: 600 }} title={s.pdNumber}>{s.pdNumber}</span>
                      <span className="cell" title={s.color}>{s.color}</span>
                      <span className="cell" title={s.collection}>{s.collection}</span>
                      <span className="cell">{s.lineBuilderName ?? "—"}</span>
                      <span className="cell" style={{ overflow: "visible" }}>
                        <span role="img" aria-label={`Progress: ${sections.map((x, i) => `${SECTIONS[i].name} ${SECTION_STATE_UI[x.state].label}`).join(", ")}`} style={{ display: "inline-flex", gap: 3 }}>
                          {sections.map((x, i) => (
                            <span key={i} title={`${SECTIONS[i].name}: ${SECTION_STATE_UI[x.state].label}`} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 26, height: 22, borderRadius: 4, fontSize: 11, fontWeight: 700, background: SECTION_STATE_UI[x.state].bg, color: SECTION_STATE_UI[x.state].fg }}>
                              {SECTIONS[i].letter}
                            </span>
                          ))}
                        </span>
                      </span>
                      <span className="cell"><span style={pillStyle(ui)}>{ui.label}</span></span>
                      <span className="cell" style={{ overflow: "visible", display: "flex", justifyContent: "center", alignItems: "center", gap: 6 }}>
                        <button
                          aria-label={`Discussion for ${s.pdNumber}${data.unread[s.id] ? `, ${data.unread[s.id]} unread` : ""}`}
                          title={`Discussion · ${s.messages} message${s.messages === 1 ? "" : "s"}`}
                          onClick={(e) => { e.stopPropagation(); openDiscussion(s.id); }}
                          style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 32, minWidth: 40, padding: "0 8px", border: "1px solid #dfe2ea", borderRadius: 6, background: "#ffffff", cursor: "pointer" }}
                        >
                          <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
                            <rect x="1.75" y="3.25" width="12.5" height="9.5" rx="1.5" fill="none" stroke="#1c2033" strokeWidth="1.4" />
                            <path d="M2.25 4l5.75 4.5L13.75 4" fill="none" stroke="#1c2033" strokeWidth="1.4" strokeLinejoin="round" />
                          </svg>
                          {data.unread[s.id] ? (
                            <span aria-hidden="true" style={{ position: "absolute", top: -7, right: -7, minWidth: 18, height: 18, padding: "0 5px", boxSizing: "border-box", borderRadius: 9, background: "#d92d3a", color: "#ffffff", fontSize: 11, fontWeight: 700, lineHeight: "18px", textAlign: "center", border: "2px solid #ffffff" }}>
                              {data.unread[s.id] > 9 ? "9+" : data.unread[s.id]}
                            </span>
                          ) : null}
                        </button>
                        {perms.edit ? (
                          <button
                            aria-label={`Edit ${s.pdNumber}`}
                            title="Edit"
                            onClick={(e) => { e.stopPropagation(); setPanel({ kind: "edit", styleId: s.id }); }}
                            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 32, minWidth: 40, padding: "0 8px", border: "1px solid #dfe2ea", borderRadius: 6, background: "#ffffff", cursor: "pointer" }}
                          >
                            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                              <path d="M10.8 2.7l2.5 2.5L5.6 12.9 2.5 13.5l.6-3.1 7.7-7.7z" fill="none" stroke="#1c2033" strokeWidth="1.4" strokeLinejoin="round" />
                              <path d="M9.3 4.2l2.5 2.5" stroke="#1c2033" strokeWidth="1.4" />
                            </svg>
                          </button>
                        ) : null}
                        <button aria-label={`Actions for ${s.pdNumber}`} aria-haspopup="true" aria-expanded={rowMenu?.id === s.id} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => openRowMenu(e, s.id)} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 32, minWidth: 44, padding: "0 10px", border: "1px solid #dfe2ea", borderRadius: 6, background: "#ffffff", cursor: "pointer" }}>
                          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                            <path d="M2.5 4h11M2.5 8h11M2.5 12h11" fill="none" stroke="#1c2033" strokeWidth="1.6" strokeLinecap="round" />
                          </svg>
                        </button>
                      </span>
                    </div>
                    {isOpen ? <Subitems style={s} readOnly={!perms.edit} users={data.users} suppliers={data.t2Companies} highlight={hits} today={today} onPatch={(subId, patch, optimistic) => patchSub(s.id, subId, patch, optimistic)} onError={setToast} /> : null}
                  </div>
                );
              })}
                </div>
                );
              })}
            </div>
          ))}
          {shown.length === 0 ? <div style={{ padding: 32, textAlign: "center", fontSize: 14, color: "#5a6075" }}>{view.search ? `No styles match “${query.trim()}” in this tab.` : "No styles match this view."}</div> : null}
        </div>
      </div>
      )}

      <div style={{ display: "flex" }}>
        <button className="tbtn btn-secondary" onClick={() => setLegend(true)}>Show status descriptions</button>
      </div>

      {rowMenu && menuStyle ? (
        <div ref={menuRef} role="menu" className="menu" style={{ position: "fixed", right: rowMenu.right, top: rowMenu.top, bottom: rowMenu.bottom, minWidth: 210, zIndex: 45 }}>
          {perms.edit ? <button role="menuitem" className="menuitem" style={rowItem} onClick={menuAction(() => setPanel({ kind: "notifications", styleId: menuStyle.id }))}>Notifications{count(menuStyle.subscribers)}</button> : null}
          <button role="menuitem" className="menuitem" style={rowItem} onClick={menuAction(() => setPanel({ kind: "history", styleId: menuStyle.id }))}>History</button>
          {perms.manageStyles ? <button role="menuitem" className="menuitem" style={rowItem} onClick={menuAction(() => setPanel({ kind: "duplicate", styleId: menuStyle.id }))}>Duplicate</button> : null}
          {perms.manageStyles && !menuStyle.cancelled ? (
            <>
              <div className="menusep" />
              <button role="menuitem" className="menuitem" style={{ ...rowItem, color: "#8a1621" }} onClick={menuAction(() => setConfirm({ kind: "cancel", styleId: menuStyle.id }))}>Cancel style</button>
            </>
          ) : null}
          {perms.admin && menuStyle.cancelled ? (
            <>
              <div className="menusep" />
              <button role="menuitem" className="menuitem" style={{ ...rowItem, color: "#1d3f94" }} onClick={menuAction(() => api<StyleDTO>(`/api/styles/${menuStyle.id}/restore`, { method: "POST" }).then(replaceStyle).catch((e) => setToast(e.message)))}>Restore style</button>
            </>
          ) : null}
        </div>
      ) : null}

      {panel?.kind === "add" ? <StyleForm mode="add" factories={factories} users={data.users} admin={perms.admin} onClose={() => setPanel(null)} onSaved={(s) => { replaceStyle(s); setPanel(null); }} /> : null}
      {panel && panelStyle && (panel.kind === "duplicate" || panel.kind === "edit") ? (
        <StyleForm key={panel.kind + panelStyle.id} mode={panel.kind} style={panelStyle} factories={factories} users={data.users} admin={perms.admin} onClose={() => setPanel(null)} onSaved={(s) => { replaceStyle(s); setPanel(null); }} onAskDelete={() => setConfirm({ kind: "delete", styleId: panelStyle.id })} />
      ) : null}
      {panel?.kind === "discussion" && panelStyle ? <DiscussionPanel style={panelStyle} author={me.name} onClose={() => setPanel(null)} onCount={onMessages} /> : null}
      {panel?.kind === "notifications" && panelStyle ? <NotificationsPanel style={panelStyle} users={data.users} onClose={() => setPanel(null)} onCount={onSubscribers} /> : null}
      {panel?.kind === "history" && panelStyle ? <HistoryPanel style={panelStyle} onClose={() => setPanel(null)} /> : null}

      {confirm && confirmStyle ? (
        confirm.kind === "cancel" ? (
          <ConfirmDialog title={`Cancel ${confirmStyle.pdNumber}?`} text="The style will be marked as Cancelled. Only an Admin can remove that status." keepLabel="Keep style" confirmLabel="Cancel style" busy={busy} onKeep={() => setConfirm(null)} onConfirm={runConfirm} />
        ) : (
          <ConfirmDialog title={`Delete ${confirmStyle.pdNumber}?`} text="The style, its subitems, discussion and history will be removed from PDM. To keep it visible as a record, cancel the style instead." keepLabel="Keep style" confirmLabel="Delete style" busy={busy} onKeep={() => setConfirm(null)} onConfirm={runConfirm} />
        )
      ) : null}
      {legend ? <Legend onClose={() => setLegend(false)} /> : null}
      {toast ? <Toast message={toast} onDone={clearToast} /> : null}
    </Shell>
  );
}
