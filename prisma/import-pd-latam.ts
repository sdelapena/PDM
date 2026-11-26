// Loads prisma/import/pd-latam.json (built by scripts/convert-pd-latam.py from the PD Latam report of 11.20.26).
// Safe to run on every deploy: styles that already exist are skipped, and TL5359 is updated only once.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { STEP_BY_NO } from "../lib/catalog";
import { storePhoto } from "../lib/storage";
import { addHistory, createStyle } from "../lib/styles";
import data from "./import/pd-latam.json";

const db = new PrismaClient();
const MARKER = `Imported from ${data.source}`;
// Existing styles the report updates (agreed with Justin); every other existing PD # is left untouched.
const UPDATE_EXISTING = new Set(["TL5359"]);

interface SubData {
  status?: string;
  reqDate?: string;
  confDate?: string;
  price?: number;
  pairs?: number;
  description?: string;
}
type Row = (typeof data.styles)[number];

const date = (iso?: string) => (iso ? new Date(iso + "T00:00:00Z") : undefined);

async function company(name: string) {
  return db.company.upsert({ where: { kind_name: { kind: "T1", name } }, create: { name, kind: "T1" }, update: {} });
}

async function justinUser(name: string) {
  const found = await db.user.findFirst({ where: { name, type: { in: ["ADMIN", "JUSTIN"] } }, orderBy: { createdAt: "asc" } });
  if (found) return found;
  // New designers get a placeholder address; the Admin sets the real one in User Management.
  const email = `${name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "")}@placeholder.invalid`;
  return db.user.create({ data: { name, email, type: "JUSTIN", isLineBuilder: true } });
}

async function factoryUser(name: string, companyId: string) {
  const email = `${name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/-$/, "")}@placeholder.invalid`;
  return db.user.upsert({ where: { email }, create: { name, email, type: "T1", companyId }, update: {} });
}

async function uploadPhoto(file: string | null): Promise<string | null> {
  if (!file) return null;
  try {
    const bytes = await readFile(path.join(__dirname, "import", "photos", file));
    const type = file.endsWith(".png") ? "image/png" : file.endsWith(".gif") ? "image/gif" : "image/jpeg";
    return await storePhoto(new File([bytes], file, { type }));
  } catch (e) {
    console.warn(`Photo ${file} not stored: ${(e as Error).message}`);
    return null;
  }
}

async function applyReport(styleId: string, row: Row, adminId: string, verb: string) {
  await db.$transaction(
    async (tx) => {
      for (const [no, raw] of Object.entries(row.subitems as unknown as Record<string, SubData>)) {
        const stepNo = Number(no);
        if (!STEP_BY_NO[stepNo].statuses.includes((raw.status ?? STEP_BY_NO[stepNo].statuses[0]) as never)) throw new Error(`Invalid status ${raw.status} for step ${no}`);
        const latest = await tx.subitem.findFirst({ where: { styleId, stepNo }, orderBy: { round: "desc" } });
        if (!latest) continue;
        await tx.subitem.update({
          where: { id: latest.id },
          data: {
            status: raw.status,
            reqDate: date(raw.reqDate),
            confDate: date(raw.confDate),
            price: raw.price,
            pairs: raw.pairs,
            description: raw.description,
          },
        });
      }
      await addHistory(tx, styleId, adminId, `${verb} from ${data.source}`, { field: "import" });
      await tx.discussionMessage.create({ data: { styleId, authorId: adminId, text: row.discussion } });
    },
    { timeout: 30000 },
  );
}

async function main() {
  const admin = await db.user.findFirst({ where: { type: "ADMIN" }, orderBy: { createdAt: "asc" } });
  if (!admin) return console.log("PD Latam import skipped: no Admin user yet.");

  const factories = new Map<string, string>();
  for (const name of new Set(data.styles.map((s) => s.factory))) factories.set(name, (await company(name)).id);
  for (const name of ["Cobán", "Perugia"]) await factoryUser(`${name} PD`, factories.get(name)!);
  const lineBuilders = new Map<string, string>();
  for (const name of new Set(data.styles.map((s) => s.lineBuilder))) lineBuilders.set(name, (await justinUser(name)).id);

  let created = 0;
  let updated = 0;
  for (const row of data.styles) {
    const existing = await db.style.findUnique({ where: { pdNumber: row.pdNumber } });
    if (existing) {
      if (!UPDATE_EXISTING.has(row.pdNumber)) continue;
      if (await db.discussionMessage.findFirst({ where: { styleId: existing.id, text: { startsWith: MARKER } } })) continue;
      const photo = await uploadPhoto(row.photo);
      if (photo) await db.style.update({ where: { id: existing.id }, data: { photo } });
      await applyReport(existing.id, row, admin.id, "Updated");
      updated++;
      continue;
    }
    const photo = await uploadPhoto(row.photo);
    const styleId = await db.$transaction((tx) =>
      createStyle(tx, {
        pdNumber: row.pdNumber,
        collection: row.collection,
        lineBuilderId: lineBuilders.get(row.lineBuilder)!,
        t1CompanyId: factories.get(row.factory)!,
        photo,
        createdById: admin.id,
      }),
    { timeout: 30000 });
    await applyReport(styleId, row, admin.id, "Imported");
    created++;
  }
  console.log(`PD Latam import: ${created} styles created, ${updated} updated.`);
}

main().finally(() => db.$disconnect());
