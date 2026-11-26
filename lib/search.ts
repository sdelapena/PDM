// Board search: case- and accent-insensitive "contains" over style fields and subitem texts.
import { STEP_BY_NO, stepTitle } from "./catalog";

export function normalize(s: string | null | undefined): string {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

interface SearchableSub {
  id: string;
  description: string | null;
  supplierName: string | null;
  ownerName: string | null;
  trackingNumber: string | null;
}
interface SearchableStyle {
  id: string;
  pdNumber: string;
  collection: string;
  color: string;
  lineBuilderName: string | null;
  factory: string;
  subitems: SearchableSub[];
}

export interface SearchResult {
  styles: Set<string>;
  /** Subitems whose own text matched, per style; their style opens with them highlighted. */
  subitems: Map<string, Set<string>>;
}

export function searchStyles(styles: SearchableStyle[], query: string): SearchResult | null {
  const q = normalize(query.trim());
  if (!q) return null;
  const result: SearchResult = { styles: new Set(), subitems: new Map() };
  for (const s of styles) {
    const own = [s.pdNumber, s.color, s.collection, s.lineBuilderName, s.factory].some((v) => normalize(v).includes(q));
    const subs = new Set(s.subitems.filter((x) => [x.description, x.supplierName, x.ownerName, x.trackingNumber].some((v) => normalize(v).includes(q))).map((x) => x.id));
    if (own || subs.size) result.styles.add(s.id);
    if (subs.size) result.subitems.set(s.id, subs);
  }
  return result;
}

export function commitmentMatches(c: { style: { pdNumber: string; factory: string }; sub: { stepNo: number; round: number; description: string | null }; rounds: number }, ownerName: string | undefined, query: string): boolean {
  const q = normalize(query.trim());
  if (!q) return true;
  const title = stepTitle(STEP_BY_NO[c.sub.stepNo], c.sub.round, c.rounds);
  return [c.style.pdNumber, c.style.factory, title, ownerName, c.sub.description].some((v) => normalize(v).includes(q));
}
