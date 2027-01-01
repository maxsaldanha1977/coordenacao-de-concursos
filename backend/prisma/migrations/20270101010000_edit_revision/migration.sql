CREATE TABLE IF NOT EXISTS "EditRevision" (
    "resource" TEXT PRIMARY KEY,
    "revision" BIGINT NOT NULL DEFAULT 0,
    "writer" TEXT,
    "claim" TEXT,
    "expiresAt" TIMESTAMPTZ(6)
);
