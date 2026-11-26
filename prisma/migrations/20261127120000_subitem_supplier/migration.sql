-- AlterTable
ALTER TABLE "Subitem" ADD COLUMN     "supplierId" TEXT;

-- CreateIndex
CREATE INDEX "Subitem_supplierId_idx" ON "Subitem"("supplierId");

-- AddForeignKey
ALTER TABLE "Subitem" ADD CONSTRAINT "Subitem_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

