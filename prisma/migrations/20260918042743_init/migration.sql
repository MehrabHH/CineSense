-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('MOVIE', 'TV');

-- CreateEnum
CREATE TYPE "TitleSource" AS ENUM ('MANUAL', 'CINEMA_LOGS', 'NOTION_DIARY', 'RECOMMENDATION');

-- CreateEnum
CREATE TYPE "UserTitleStatus" AS ENUM ('WATCHED', 'WATCHING', 'PAUSED', 'DROPPED', 'WATCHLIST', 'DISMISSED');

-- CreateEnum
CREATE TYPE "Feedback" AS ENUM ('LIKED', 'DISLIKED');

-- CreateEnum
CREATE TYPE "ImportSource" AS ENUM ('CINEMA_LOGS', 'NOTION_CSV', 'NOTION_ZIP');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('PARSING', 'AWAITING_REVIEW', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "MatchMethod" AS ENUM ('IMDB_ID', 'TITLE_YEAR_TYPE', 'MULTI_SEARCH', 'PARENT_SERIES', 'MANUAL');

-- CreateEnum
CREATE TYPE "MatchState" AS ENUM ('PENDING', 'AUTO_MATCHED', 'NEEDS_REVIEW', 'UNMATCHED', 'CONFIRMED', 'ATTACHED_TO_PARENT', 'REJECTED', 'SKIPPED', 'DUPLICATE');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "titles" (
    "id" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "mediaType" "MediaType" NOT NULL,
    "name" TEXT NOT NULL,
    "originalName" TEXT,
    "overview" TEXT,
    "tagline" TEXT,
    "posterPath" TEXT,
    "backdropPath" TEXT,
    "releaseDate" TIMESTAMP(3),
    "runtime" INTEGER,
    "language" TEXT,
    "genres" TEXT[],
    "keywords" TEXT[],
    "credits" JSONB,
    "voteAverage" DOUBLE PRECISION,
    "voteCount" INTEGER,
    "popularity" DOUBLE PRECISION,
    "seasonCount" INTEGER,
    "episodeCount" INTEGER,
    "imdbId" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "detailFetchedAt" TIMESTAMP(3),

    CONSTRAINT "titles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_titles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "titleId" TEXT NOT NULL,
    "status" "UserTitleStatus" NOT NULL,
    "rating" DOUBLE PRECISION,
    "feedback" "Feedback",
    "review" TEXT,
    "notes" TEXT,
    "favoriteRank" INTEGER,
    "isWatchOfYear" BOOLEAN NOT NULL DEFAULT false,
    "isRewatch" BOOLEAN NOT NULL DEFAULT false,
    "detailScores" JSONB,
    "personalGenres" TEXT[],
    "source" "TitleSource" NOT NULL DEFAULT 'MANUAL',
    "watchedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_titles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taste_profiles" (
    "userId" TEXT NOT NULL,
    "profile" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "inputSignature" TEXT NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aiProfile" JSONB,
    "aiSignature" TEXT,
    "aiComputedAt" TIMESTAMP(3),

    CONSTRAINT "taste_profiles_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "recommendation_runs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recommendation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendations" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "titleId" TEXT NOT NULL,
    "runId" TEXT,
    "score" DOUBLE PRECISION NOT NULL,
    "reasons" JSONB NOT NULL,
    "surfacedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    "feedback" "Feedback",

    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_runs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" "ImportSource" NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileHash" TEXT NOT NULL,
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "screenRows" INTEGER NOT NULL DEFAULT 0,
    "skippedRows" INTEGER NOT NULL DEFAULT 0,
    "autoMatched" INTEGER NOT NULL DEFAULT 0,
    "needsReview" INTEGER NOT NULL DEFAULT 0,
    "unmatched" INTEGER NOT NULL DEFAULT 0,
    "duplicates" INTEGER NOT NULL DEFAULT 0,
    "importedRows" INTEGER NOT NULL DEFAULT 0,
    "columnMap" JSONB,
    "normalizerVersion" TEXT NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'PARSING',
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "import_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imported_entries" (
    "id" TEXT NOT NULL,
    "importRunId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rowIndex" INTEGER NOT NULL,
    "rawTitle" TEXT NOT NULL,
    "rawOriginalTitle" TEXT,
    "rawYear" TEXT,
    "rawType" TEXT,
    "rawStatus" TEXT,
    "raw" JSONB NOT NULL,
    "normalized" JSONB NOT NULL,
    "transformations" JSONB,
    "warnings" TEXT[],
    "matchState" "MatchState" NOT NULL DEFAULT 'PENDING',
    "matchMethod" "MatchMethod",
    "matchConfidence" DOUBLE PRECISION,
    "candidates" JSONB,
    "isEpisodeLevel" BOOLEAN NOT NULL DEFAULT false,
    "episodeLabel" TEXT,
    "titleId" TEXT,
    "userTitleId" TEXT,

    CONSTRAINT "imported_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "titles_popularity_idx" ON "titles"("popularity" DESC);

-- CreateIndex
CREATE INDEX "titles_mediaType_idx" ON "titles"("mediaType");

-- CreateIndex
CREATE INDEX "titles_imdbId_idx" ON "titles"("imdbId");

-- CreateIndex
CREATE UNIQUE INDEX "titles_tmdbId_mediaType_key" ON "titles"("tmdbId", "mediaType");

-- CreateIndex
CREATE INDEX "user_titles_userId_status_idx" ON "user_titles"("userId", "status");

-- CreateIndex
CREATE INDEX "user_titles_userId_source_idx" ON "user_titles"("userId", "source");

-- CreateIndex
CREATE UNIQUE INDEX "user_titles_userId_titleId_key" ON "user_titles"("userId", "titleId");

-- CreateIndex
CREATE INDEX "recommendation_runs_userId_signature_idx" ON "recommendation_runs"("userId", "signature");

-- CreateIndex
CREATE INDEX "recommendations_userId_surfacedAt_idx" ON "recommendations"("userId", "surfacedAt" DESC);

-- CreateIndex
CREATE INDEX "recommendations_userId_titleId_idx" ON "recommendations"("userId", "titleId");

-- CreateIndex
CREATE INDEX "import_runs_userId_startedAt_idx" ON "import_runs"("userId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "import_runs_userId_fileHash_idx" ON "import_runs"("userId", "fileHash");

-- CreateIndex
CREATE UNIQUE INDEX "imported_entries_userTitleId_key" ON "imported_entries"("userTitleId");

-- CreateIndex
CREATE INDEX "imported_entries_userId_matchState_idx" ON "imported_entries"("userId", "matchState");

-- CreateIndex
CREATE UNIQUE INDEX "imported_entries_importRunId_rowIndex_key" ON "imported_entries"("importRunId", "rowIndex");

-- AddForeignKey
ALTER TABLE "user_titles" ADD CONSTRAINT "user_titles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_titles" ADD CONSTRAINT "user_titles_titleId_fkey" FOREIGN KEY ("titleId") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taste_profiles" ADD CONSTRAINT "taste_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendation_runs" ADD CONSTRAINT "recommendation_runs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_titleId_fkey" FOREIGN KEY ("titleId") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_runId_fkey" FOREIGN KEY ("runId") REFERENCES "recommendation_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_runs" ADD CONSTRAINT "import_runs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_entries" ADD CONSTRAINT "imported_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_entries" ADD CONSTRAINT "imported_entries_importRunId_fkey" FOREIGN KEY ("importRunId") REFERENCES "import_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_entries" ADD CONSTRAINT "imported_entries_titleId_fkey" FOREIGN KEY ("titleId") REFERENCES "titles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_entries" ADD CONSTRAINT "imported_entries_userTitleId_fkey" FOREIGN KEY ("userTitleId") REFERENCES "user_titles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
