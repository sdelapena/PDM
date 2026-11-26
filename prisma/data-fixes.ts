// One-off corrections to data that is already in the database. Runs on every deploy; each fix is idempotent.
import { PrismaClient } from "@prisma/client";
import { hasSupplier, statusLabel, STEPS } from "../lib/catalog";
import { addHistory } from "../lib/styles";
import data from "./import/pd-latam.json";

const db = new PrismaClient();

/**
 * Styles imported from the PD Latam report: Collection takes the report's project name where it is still empty,
 * and Proto moves to the new Finished / Shipped statuses where nobody has changed it since the import.
 */
async function pdLatamCollectionsAndProto(adminId: string) {
  let collections = 0;
  let protos = 0;
  for (const row of data.styles) {
    const style = await db.style.findUnique({ where: { pdNumber: row.pdNumber }, select: { id: true, collection: true } });
    if (!style) continue;
    if (!style.collection && row.collection) {
      await db.$transaction(async (tx) => {
        await tx.style.update({ where: { id: style.id }, data: { collection: row.collection } });
        await addHistory(tx, style.id, adminId, `Collection → ${row.collection} (project in ${data.source})`, { field: "collection", oldValue: "", newValue: row.collection });
      });
      collections++;
    }
    const target = (row.subitems as unknown as Record<string, { status?: string }>)["6"]?.status;
    if (!target || target === row.protoFirstLoad) continue;
    const proto = await db.subitem.findFirst({ where: { styleId: style.id, stepNo: 6 }, orderBy: { round: "desc" } });
    if (!proto || proto.status !== row.protoFirstLoad) continue;
    const touched = await db.historyEntry.findFirst({ where: { styleId: style.id, field: "status", description: { startsWith: "Proto" } } });
    if (touched) continue;
    await db.$transaction(async (tx) => {
      await tx.subitem.update({ where: { id: proto.id }, data: { status: target } });
      await addHistory(tx, style.id, adminId, `Proto: status → ${statusLabel(target)} (reclassified from ${data.source})`, {
        field: "status",
        oldValue: statusLabel(proto.status),
        newValue: statusLabel(target),
      });
    });
    protos++;
  }
  console.log(`Data fixes: ${collections} collections filled, ${protos} protos reclassified.`);
}

// Supplier names as they appear at the end of leather descriptions ("Tripoli cuoio-Lefarc") -> T2 company.
const SUPPLIER_ALIASES: Record<string, string> = {
  lefarc: "Lefarc",
  acmod: "Acmod",
  acmond: "Acmod",
  zinder: "Zinder",
  "c. bisonte": "C. Bisonte",
  bernal: "Bernal",
  curtiembres: "Curtiembres",
  krom: "Krom",
  concurmex: "Concurmex",
  coban: "Cobán",
  "cobán": "Cobán",
  tbs: "TBS",
  antares: "Antares",
  cubasa: "Cubasa",
  bretco: "Bretco",
  pm: "Proveeduría Mundial",
};
const TRAILING_SUPPLIER = /^(.*?)\s*[-–]\s*([^-–/]+?)\s*$/;

/** Parses "Leather - Supplier". When the supplier is only in the first of two "//" leathers, the text is kept. */
function splitSupplier(description: string): { supplier: string; text: string } | null {
  const whole = TRAILING_SUPPLIER.exec(description);
  const name = whole && SUPPLIER_ALIASES[whole[2].toLowerCase()];
  if (whole && name && whole[1]) return { supplier: name, text: whole[1] };
  const first = TRAILING_SUPPLIER.exec(description.split("//")[0].trim());
  const firstName = first && SUPPLIER_ALIASES[first[2].toLowerCase()];
  return description.includes("//") && firstName ? { supplier: firstName, text: description } : null;
}

/** Leather and Material 3 subitems get a Supplier from their description, and the supplier name leaves the text. */
async function suppliersFromLeatherText(adminId: string) {
  const companies = new Map<string, string>();
  for (const name of new Set(Object.values(SUPPLIER_ALIASES))) {
    const c = await db.company.upsert({ where: { kind_name: { kind: "T2", name } }, create: { name, kind: "T2" }, update: {} });
    companies.set(name, c.id);
  }
  const steps = STEPS.filter(hasSupplier).map((s) => s.no);
  const subs = await db.subitem.findMany({ where: { stepNo: { in: steps }, supplierId: null, description: { not: null }, style: { deletedAt: null } } });
  const firstUser = new Map<string, string | null>();
  const perStyle = new Map<string, number>();
  for (const s of subs) {
    const parsed = splitSupplier(s.description!);
    if (!parsed) continue;
    const supplierId = companies.get(parsed.supplier)!;
    if (!firstUser.has(supplierId)) {
      firstUser.set(supplierId, (await db.user.findFirst({ where: { companyId: supplierId }, orderBy: { createdAt: "asc" } }))?.id ?? null);
    }
    await db.subitem.update({
      where: { id: s.id },
      data: { supplierId, description: parsed.text.slice(0, 40), ...(firstUser.get(supplierId) ? { ownerId: firstUser.get(supplierId) } : {}) },
    });
    perStyle.set(s.styleId, (perStyle.get(s.styleId) ?? 0) + 1);
  }
  for (const [styleId, n] of perStyle) {
    await db.$transaction((tx) => addHistory(tx, styleId, adminId, `Supplier filled on ${n} leather/material subitem${n === 1 ? "" : "s"} from their Leather / Color text`, { field: "supplier" }));
  }
  console.log(`Data fixes: suppliers filled on ${[...perStyle.values()].reduce((a, b) => a + b, 0)} subitems in ${perStyle.size} styles.`);
}

async function main() {
  const admin = await db.user.findFirst({ where: { type: "ADMIN" }, orderBy: { createdAt: "asc" } });
  if (!admin) return console.log("Data fixes skipped: no Admin user yet.");
  await pdLatamCollectionsAndProto(admin.id);
  await suppliersFromLeatherText(admin.id);
}

main().finally(() => db.$disconnect());
