-- CreateTable
CREATE TABLE "DiscussionRead" (
    "styleId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscussionRead_pkey" PRIMARY KEY ("styleId","userId")
);

-- AddForeignKey
ALTER TABLE "DiscussionRead" ADD CONSTRAINT "DiscussionRead_styleId_fkey" FOREIGN KEY ("styleId") REFERENCES "Style"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscussionRead" ADD CONSTRAINT "DiscussionRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Everything posted before this change counts as already read.
INSERT INTO "DiscussionRead" ("styleId", "userId", "lastReadAt")
SELECT s."id", u."id", CURRENT_TIMESTAMP FROM "Style" s CROSS JOIN "User" u;

-- Target Price statuses are now Pending / Defined (still set automatically from the price).
UPDATE "Subitem" SET "status" = CASE WHEN "targetPrice" IS NULL THEN 'TARGET_PENDING' ELSE 'DEFINED' END WHERE "stepNo" = 2;
