-- DropForeignKey
ALTER TABLE "user_titles" DROP CONSTRAINT "user_titles_titleId_fkey";

-- AlterTable
ALTER TABLE "user_titles" ADD COLUMN     "sourceKey" TEXT,
ADD COLUMN     "sourceMediaType" "MediaType",
ADD COLUMN     "sourceMetadata" JSONB,
ADD COLUMN     "sourceName" TEXT,
ADD COLUMN     "sourceYear" INTEGER,
ALTER COLUMN "titleId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "user_titles_userId_sourceKey_key" ON "user_titles"("userId", "sourceKey");

-- AddForeignKey
ALTER TABLE "user_titles" ADD CONSTRAINT "user_titles_titleId_fkey" FOREIGN KEY ("titleId") REFERENCES "titles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

