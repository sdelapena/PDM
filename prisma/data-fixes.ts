// One-off corrections to data that is already in the database. Runs on every deploy; each fix is idempotent.
import { PrismaClient } from "@prisma/client";
import { statusLabel } from "../lib/catalog";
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

async function main() {
  const admin = await db.user.findFirst({ where: { type: "ADMIN" }, orderBy: { createdAt: "asc" } });
  if (!admin) return console.log("Data fixes skipped: no Admin user yet.");
  await pdLatamCollectionsAndProto(admin.id);
}

main().finally(() => db.$disconnect());
