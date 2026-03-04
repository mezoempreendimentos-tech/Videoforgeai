-- ============================================================
-- VideoForge AI — PostgreSQL Initialization Script
-- Runs automatically when the PostgreSQL container starts
-- for the first time (via docker-entrypoint-initdb.d/)
-- ============================================================

-- Create extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";   -- For fuzzy text search

-- ─── Projects ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "Project" (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name        VARCHAR(255) NOT NULL,
    prompt      TEXT NOT NULL,
    config      JSONB NOT NULL DEFAULT '{}',
    status      VARCHAR(50) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'running', 'completed', 'failed', 'paused')),
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_project_status    ON "Project" (status);
CREATE INDEX idx_project_createdat ON "Project" ("createdAt" DESC);

-- ─── Step Runs ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "StepRun" (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    "projectId"   UUID NOT NULL REFERENCES "Project"(id) ON DELETE CASCADE,
    "stageId"     SMALLINT NOT NULL CHECK ("stageId" BETWEEN 1 AND 7),
    "stageName"   VARCHAR(100) NOT NULL,
    status        VARCHAR(50) NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'running', 'completed', 'failed', 'skipped')),
    "apiUsed"     VARCHAR(100),
    "animationApi" VARCHAR(100),
    "musicApi"    VARCHAR(100),
    output        JSONB,
    attempts      JSONB DEFAULT '[]',
    "startedAt"   TIMESTAMPTZ,
    "completedAt" TIMESTAMPTZ,
    "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_steprun_project ON "StepRun" ("projectId");
CREATE INDEX idx_steprun_stage   ON "StepRun" ("stageId");
CREATE INDEX idx_steprun_status  ON "StepRun" (status);

-- ─── Assets ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "Asset" (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    "projectId"   UUID NOT NULL REFERENCES "Project"(id) ON DELETE CASCADE,
    "stepRunId"   UUID REFERENCES "StepRun"(id) ON DELETE SET NULL,
    type          VARCHAR(50) NOT NULL CHECK (type IN ('image', 'audio', 'video')),
    subtype       VARCHAR(100),   -- narration, music, animation, scene, final
    filename      VARCHAR(500) NOT NULL,
    "storagePath" VARCHAR(1000) NOT NULL,
    "storageUrl"  VARCHAR(2000),
    "sizeBytes"   BIGINT,
    duration      FLOAT,          -- seconds (for audio/video)
    metadata      JSONB,          -- width, height, fps, bitrate, codec, checksum
    checksum      VARCHAR(64),    -- SHA-256 hex
    "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_asset_project  ON "Asset" ("projectId");
CREATE INDEX idx_asset_type     ON "Asset" (type);
CREATE INDEX idx_asset_subtype  ON "Asset" (subtype);

-- ─── API Usage Log ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "ApiUsageLog" (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    "projectId" UUID REFERENCES "Project"(id) ON DELETE SET NULL,
    "apiName"   VARCHAR(100) NOT NULL,
    "taskType"  VARCHAR(100) NOT NULL,
    tokens      INTEGER,
    cost        DECIMAL(10, 6),
    "latencyMs" INTEGER,
    status      VARCHAR(50) NOT NULL DEFAULT 'success',
    error       TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_usage_api     ON "ApiUsageLog" ("apiName");
CREATE INDEX idx_usage_date    ON "ApiUsageLog" ("createdAt" DESC);
CREATE INDEX idx_usage_project ON "ApiUsageLog" ("projectId");

-- ─── API Configuration ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS "ApiConfig" (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    "apiName"   VARCHAR(100) NOT NULL UNIQUE,
    encrypted   TEXT NOT NULL,    -- AES-256-GCM encrypted key
    model       VARCHAR(200),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Trigger: auto-update updatedAt ──────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW."updatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE 'plpgsql';

CREATE TRIGGER update_project_updated_at
    BEFORE UPDATE ON "Project"
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

CREATE TRIGGER update_apiconfig_updated_at
    BEFORE UPDATE ON "ApiConfig"
    FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- ─── Seed: example project (optional, comment out for clean start)
-- INSERT INTO "Project" (name, prompt, config, status)
-- VALUES (
--     'Demo: Magical Forest',
--     'A child exploring a magical forest and discovering a hidden world',
--     '{"duration": 60, "format": "16:9", "audience": "children", "animation": "dynamic", "audio": {"narration": true, "music": true}}',
--     'completed'
-- );

COMMENT ON TABLE "Project"    IS 'VideoForge AI projects — each one represents a full video generation job';
COMMENT ON TABLE "StepRun"    IS 'Individual pipeline stage executions within a project';
COMMENT ON TABLE "Asset"      IS 'Generated files (images, audio, video) associated with a project';
COMMENT ON TABLE "ApiUsageLog" IS 'API call log for cost tracking and debugging';
COMMENT ON TABLE "ApiConfig"  IS 'Encrypted API key storage per provider';
