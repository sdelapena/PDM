import type { User } from "@prisma/client";
import { db } from "./db";

/** Messages from other people posted after the user last opened each style's discussion. */
export async function unreadCounts(user: Pick<User, "id" | "createdAt">, styleIds: string[]): Promise<Record<string, number>> {
  if (styleIds.length === 0) return {};
  const [reads, messages] = await Promise.all([
    db.discussionRead.findMany({ where: { userId: user.id, styleId: { in: styleIds } }, select: { styleId: true, lastReadAt: true } }),
    db.discussionMessage.findMany({
      where: { styleId: { in: styleIds }, authorId: { not: user.id }, createdAt: { gt: user.createdAt } },
      select: { styleId: true, createdAt: true },
    }),
  ]);
  const lastRead = new Map(reads.map((r) => [r.styleId, r.lastReadAt]));
  const out: Record<string, number> = {};
  for (const m of messages) {
    const seen = lastRead.get(m.styleId);
    if (!seen || m.createdAt > seen) out[m.styleId] = (out[m.styleId] ?? 0) + 1;
  }
  return out;
}

export async function markRead(userId: string, styleId: string): Promise<void> {
  const now = new Date();
  await db.discussionRead.upsert({ where: { styleId_userId: { styleId, userId } }, create: { styleId, userId, lastReadAt: now }, update: { lastReadAt: now } });
}
