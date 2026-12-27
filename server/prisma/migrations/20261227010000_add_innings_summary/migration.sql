-- CreateTable
CREATE TABLE "InningsSummary" (
    "id" SERIAL NOT NULL,
    "matchId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "innings" INTEGER NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "highlights" JSONB NOT NULL DEFAULT '[]',
    "source" TEXT NOT NULL DEFAULT 'template',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InningsSummary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InningsSummary_matchId_round_innings_idx" ON "InningsSummary"("matchId", "round", "innings");

-- CreateIndex
CREATE UNIQUE INDEX "InningsSummary_matchId_round_innings_key" ON "InningsSummary"("matchId", "round", "innings");
