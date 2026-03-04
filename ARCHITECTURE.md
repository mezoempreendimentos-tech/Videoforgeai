# Architecture

Technical deep-dive into VideoForge AI's design, data flows, and component responsibilities.

## Table of Contents

- [Overview](#overview)
- [Component Map](#component-map)
- [Backend Architecture](#backend-architecture)
- [Frontend Architecture](#frontend-architecture)
- [Data Flow — Full Pipeline](#data-flow--full-pipeline)
- [API Integration Layer](#api-integration-layer)
- [Security Model](#security-model)
- [Storage Architecture](#storage-architecture)
- [Real-Time Communication](#real-time-communication)
- [Error Handling & Fallback](#error-handling--fallback)
- [Database Schema](#database-schema)
- [Queue System](#queue-system)
- [Design Decisions](#design-decisions)

---

## Overview

VideoForge AI follows a **layered service architecture** with three primary concerns cleanly separated:

```
┌──────────────────────────────────────────────────┐
│  Presentation Layer (public/)                    │
│  Vanilla JS SPA — no framework dependency        │
├──────────────────────────────────────────────────┤
│  Orchestration Layer (server.js + routes/)       │
│  Express + Socket.IO — coordinates everything    │
├──────────────────────────────────────────────────┤
│  Service Layer (src/services/)                   │
│  Business logic — workflow, storage, queue       │
├──────────────────────────────────────────────────┤
│  Integration Layer (src/integrations/)           │
│  15+ API adapters — uniform interface            │
├──────────────────────────────────────────────────┤
│  Infrastructure Layer (src/utils/, src/database/)│
│  Crypto, logging, polling, asset handlers        │
└──────────────────────────────────────────────────┘
```

---

## Component Map

```
videoforge-ai/
│
├── server.js                    Entry point. Express app + Socket.IO.
│                                Mounts all routers, serves public/,
│                                handles graceful shutdown.
│
├── public/                      ─── FRONTEND (SPA) ───
│   ├── index.html               Shell: 5 views (home, new-project,
│   │                            workflow, project-detail, api-settings)
│   ├── app.js                   SPA router. Orchestrates all modules.
│   │                            Handles navigation, form submission,
│   │                            project CRUD in localStorage.
│   ├── workflow-client.js       WorkflowState + AttemptHistory.
│   │                            Connects to Socket.IO, emits approvals,
│   │                            retries, skip requests.
│   ├── api-selector.js          Catalogue of 20 APIs with metadata.
│   │                            Type guards per task. Modal UI.
│   ├── audience-selector.js     Audience presets → CSS theme + prompt
│   │                            modifier injection.
│   ├── workflow-status-monitor.js  Polls /api/workflow/step[4,6]/:id/status
│   │                            Shows ETA, progress bar, fallback options.
│   ├── asset-preview.js         Audio + video players. Gallery grid.
│   │                            Download links. Asset deletion.
│   ├── auth.html / auth.js      API key management with Web Crypto API.
│   │                            AES-256-GCM encryption in-browser.
│   └── styles.css               Design system. Dark theme. Mobile-first.
│
├── src/
│   │
│   ├── services/                ─── CORE BUSINESS LOGIC ───
│   │   ├── google-service.js    Unified Google facade:
│   │   │                        • geminiExpand(prompt) → expanded JSON
│   │   │                        • geminiStoryboard(expanded, scenes) → []
│   │   │                        • imagenGenerate(prompt, style) → Buffer
│   │   │                        • ttsGenerate(script, voice) → Buffer
│   │   │                        • visionAnalyze(imageBuffer) → metadata
│   │   ├── mureka-service.js    Job-based music generation.
│   │   │                        pollUntilComplete() with backoff.
│   │   │                        Multi-track for long videos (>300s).
│   │   ├── runway-service.js    Animation generation (primary).
│   │   │                        Concurrent scene processing.
│   │   ├── pika-service.js      Animation fallback. Same interface
│   │   │                        as runway-service.js (drop-in).
│   │   ├── workflow-executor.js Pipeline runner. Calls each service
│   │   │                        in sequence, handles approval gates,
│   │   │                        persists StepRun records.
│   │   ├── asset-storage.js     Storage abstraction:
│   │   │                        • local → uploads/
│   │   │                        • S3 → AWS bucket
│   │   │                        uploadFile / downloadUrl / delete
│   │   └── queue-system.js      Bull (Redis) / in-memory fallback.
│   │                            Job lifecycle: pending→active→done/fail.
│   │
│   ├── integrations/            ─── API ADAPTERS (15+) ───
│   │   ├── google-gemini.js     @google/generative-ai SDK wrapper.
│   │   ├── google-imagen.js     Vertex AI REST (Imagen 3).
│   │   ├── google-tts.js        Google Cloud TTS REST.
│   │   ├── anthropic-claude.js  @anthropic-ai/sdk wrapper.
│   │   ├── openai-gpt.js        openai SDK (chat completions).
│   │   ├── openai-dalle.js      openai SDK (images.generate).
│   │   ├── openai-tts.js        openai SDK (audio.speech).
│   │   ├── elevenlabs-tts.js    ElevenLabs REST + SSML.
│   │   ├── stability-ai.js      Stability AI REST (SDXL).
│   │   ├── runway-video.js      RunwayML REST v1.
│   │   ├── pika-labs.js         Pika Labs REST.
│   │   ├── mureka-music.js      Mureka REST v1.
│   │   ├── udio-music.js        Udio REST fallback.
│   │   ├── replicate-models.js  replicate SDK.
│   │   └── huggingface-models.js  @huggingface/inference SDK.
│   │
│   ├── routes/                  ─── EXPRESS ROUTERS ───
│   │   ├── workflow.js          POST /api/workflow/step[1-7]
│   │   │                        POST /api/workflow/approve/:stepId
│   │   │                        POST /api/workflow/skip/:stepId
│   │   ├── workflow-step4.js    Animation-specific: start, status,
│   │   │                        cancel, retry, skip, providers.
│   │   ├── workflow-step6.js    Music-specific: start, status,
│   │   │                        cancel, retry, skip, styles.
│   │   ├── assets.js            GET /api/assets/:id (stream)
│   │   │                        GET /api/assets (list by project)
│   │   │                        DELETE /api/assets/:id
│   │   ├── api-config.js        CRUD for API key configurations.
│   │   ├── api-status.js        GET /api/status (ping all APIs).
│   │   ├── api-test.js          POST /api/test-api/:apiId
│   │   └── projects.js          CRUD /api/projects
│   │
│   ├── middleware/
│   │   ├── auth.js              API key extraction from headers.
│   │   │                        Session management. Rate limiting.
│   │   ├── error-handler.js     Global Express error handler.
│   │   │                        Classifies errors by type and API.
│   │   └── logger.js            Winston structured JSON logger.
│   │                            Request logging (Morgan).
│   │
│   ├── utils/
│   │   ├── crypto.js            AES-256-GCM encrypt/decrypt.
│   │   │                        Key derivation from ENCRYPTION_SECRET.
│   │   ├── polling-engine.js    Reusable async polling:
│   │   │                        • configurable interval + backoff
│   │   │                        • AbortController for cancellation
│   │   │                        • ETA calculation
│   │   ├── quota-manager.js     Per-key quota tracking.
│   │   │                        RPM / RPD / cost per call.
│   │   └── logger.js            Winston instance export.
│   │
│   ├── database/
│   │   ├── asset-manager.js     Asset CRUD + metadata validation.
│   │   ├── image-asset-handler.js  Download + save image, checksum,
│   │   │                        register Asset in DB.
│   │   ├── audio-asset-handler.js  Download + save audio (mp3/wav),
│   │   │                        ffprobe metadata, register Asset.
│   │   └── video-asset-handler.js  Download + save video (mp4),
│   │                        ffprobe metadata (res, fps, codec).
│   │
│   └── constants/
│       └── api-endpoints.js     Central registry: all API base URLs,
│                                default headers, timeout values,
│                                supported task types per API.
│
├── prisma/
│   └── schema.prisma            Project, StepRun, Asset, ApiUsageLog,
│                                ApiConfig models.
│
└── tests/
    └── integration/             Jest tests with nock mocks.
        ├── mureka.test.js       Success, multi-track, retry, timeout.
        └── runway-pika.test.js  Fallback chain, cancellation.
```

---

## Backend Architecture

### Request Lifecycle

```
HTTP Request
    │
    ▼
┌─────────────────────────────────────────────────────────────┐
│  Express Middleware Stack                                   │
│  1. helmet() — security headers                            │
│  2. cors() — CORS policy                                   │
│  3. compression() — gzip responses                         │
│  4. express.json() — body parsing                          │
│  5. morgan() — request logging                             │
│  6. rateLimit() — per-IP throttling                        │
│  7. auth.js — API key extraction + session                 │
└───────────────────────────────┬─────────────────────────────┘
                                │
    ▼
┌─────────────────────────────────────────────────────────────┐
│  Router (routes/)                                          │
│  Matches method + path → handler function                  │
└───────────────────────────────┬─────────────────────────────┘
                                │
    ▼
┌─────────────────────────────────────────────────────────────┐
│  Service Layer (src/services/)                             │
│  Business logic, API orchestration, DB writes              │
└───────────────────────────────┬─────────────────────────────┘
                                │
    ▼
┌─────────────────────────────────────────────────────────────┐
│  Integration Layer (src/integrations/)                     │
│  Actual API calls, polling, file downloads                 │
└───────────────────────────────┬─────────────────────────────┘
                                │
    ▼
HTTP Response / WebSocket Event
```

### Workflow Executor — Stage Machine

```javascript
// Simplified state machine
WorkflowExecutor {
  stages: [
    { id: 1, name: 'prompt',    service: GoogleService.expand,    optional: false },
    { id: 2, name: 'storyboard',service: GoogleService.storyboard,optional: false },
    { id: 3, name: 'images',    service: GoogleService.imagen,    optional: false },
    { id: 4, name: 'animation', service: AnimationOrchestrator,   optional: true  },
    { id: 5, name: 'narration', service: GoogleService.tts,       optional: true  },
    { id: 6, name: 'music',     service: MurekaService,           optional: true  },
    { id: 7, name: 'compile',   service: FFmpegHandler,           optional: false },
  ],

  async run(project, options) {
    for (const stage of this.stages) {
      // 1. Emit: stage_start event via Socket.IO
      // 2. Execute with retry + fallback
      // 3. Save assets via asset handlers
      // 4. Persist StepRun to database
      // 5. In manual mode: pause → await approval event
      // 6. Emit: stage_complete or stage_error
    }
    // 7. Compile final assets
    // 8. Emit: workflow_complete
  }
}
```

---

## Frontend Architecture

### SPA Routing

The frontend is a single-page application with 5 named views rendered into a `<main>` element:

```
#home           → Dashboard + recent projects + API status
#new-project    → Creation form + API selector per stage
#workflow       → Live execution + approval gates
#project-detail → View assets, download, rerun
#api-settings   → API key management + connection tests
```

Navigation is hash-based (`window.location.hash`), with `app.js` handling all view rendering and DOM event delegation.

### Module Dependency Graph

```
app.js
  ├── mock-data.js          (API catalogue, project fixtures)
  ├── audience-selector.js  (audience themes, CSS injection)
  ├── api-selector.js       (type guards, modal rendering)
  │   └── mock-data.js
  ├── responsive-components.js  (toasts, modals, banners)
  └── workflow-client.js    (Socket.IO, state, history)
      └── workflow-status-monitor.js  (step 4/6 polling)
          └── asset-preview.js  (players, gallery)
```

### State Management

All client-side state is managed via `WorkflowState` in `workflow-client.js`:

```javascript
// Persisted to localStorage
WorkflowState = {
  currentProject: { id, config, audienceType, selectedApis },
  steps: {
    1: { status, output, apiUsed, attempts, approvedAt },
    // ...
    7: { status, output, assets }
  },
  history: AttemptHistory[]
}
```

---

## API Integration Layer

### Uniform Adapter Interface

Every integration in `src/integrations/` implements the same interface:

```typescript
interface ApiAdapter {
  // Execute the primary task for this API
  execute(params: TaskParams): Promise<TaskResult>

  // Test connectivity (used by /api/test-api/:id)
  testConnection(apiKey: string): Promise<{ ok: boolean, latency: number }>

  // Return API-specific metadata
  getMetadata(): ApiMetadata
}
```

### Type Guard System

APIs are tagged with their capability types. The mapping enforces that an API is **never** used for a task it cannot perform:

```javascript
// src/constants/api-endpoints.js
const API_CAPABILITIES = {
  'google-gemini':  ['text', 'multimodal'],
  'google-imagen':  ['image'],
  'google-tts':     ['tts'],
  'elevenlabs':     ['tts'],
  'runway':         ['video-animation'],
  'pika':           ['video-animation'],
  'mureka':         ['music'],
  'udio':           ['music'],
  'stability-ai':   ['image'],
  'openai-dalle':   ['image'],
};

const TASK_REQUIREMENTS = {
  'step3-images':    ['image'],
  'step4-animation': ['video-animation'],
  'step5-narration': ['tts'],
  'step6-music':     ['music'],
};

// Enforced in api-mapping.js — NEVER allows ElevenLabs for images, etc.
```

---

## Security Model

### API Key Lifecycle

```
User enters key in auth.html
        │
        ▼ (browser, never leaves client as plaintext)
Web Crypto API — AES-256-GCM
  key = PBKDF2(ENCRYPTION_SECRET, salt, 100000 iterations)
  encrypted = AES-256-GCM(plaintext, key, iv)
        │
        ▼
localStorage.setItem('vf_keys', JSON.stringify({
  ciphertext: base64(encrypted),
  iv: base64(iv),
  salt: base64(salt)
}))
        │
        ▼ (per-request, in header)
X-VF-Keys: <encrypted blob>
        │
        ▼ (server-side, src/utils/crypto.js)
decrypt(blob, ENCRYPTION_SECRET) → plaintext key
        │
        ▼
API call with plaintext key (never logged, never persisted)
```

**Key security properties:**
- ✅ Plaintext key never stored in localStorage
- ✅ Plaintext key never logged (filtered in Morgan + Winston)
- ✅ Keys invalidated if `ENCRYPTION_SECRET` changes
- ✅ Per-request decryption (no in-memory caching of plaintext)

---

## Storage Architecture

### Local Storage (default)

```
uploads/
├── images/
│   └── {projectId}/
│       ├── scene_1.png
│       ├── scene_2.png
│       └── ...
├── audio/
│   └── {projectId}/
│       ├── narration.mp3
│       └── music.mp3
├── video/
│   └── {projectId}/
│       ├── video_final.mp4
│       └── scene_animations/
│           ├── scene_1.mp4
│           └── ...
└── temp/
    └── {jobId}/     ← cleaned up after compilation
```

### S3 Storage (production)

When `STORAGE_DRIVER=s3`, `asset-storage.js` proxies all operations to AWS S3. Assets are served via presigned URLs (default: 1 hour expiry) through `/api/assets/:id`.

---

## Real-Time Communication

### Socket.IO Event Bus

```javascript
// Server → Client events
'stage:start'    { stageId, stageName, apiName }
'stage:progress' { stageId, percent, message, eta }
'stage:complete' { stageId, output, assetIds }
'stage:error'    { stageId, error, retryCount, fallbackOptions }
'stage:waiting'  { stageId, reason: 'approval' }
'workflow:done'  { projectId, assets: { video, narration, music } }
'workflow:failed'{ projectId, stageId, finalError }

// Client → Server events
'approve:stage'  { stageId }
'retry:stage'    { stageId, apiOverride? }
'skip:stage'     { stageId }
'cancel:workflow'{ projectId }
```

---

## Error Handling & Fallback

### Error Classification

```javascript
// src/error-handler.js
ErrorTypes = {
  RATE_LIMIT:    { retryAfter: true,  fallback: true  },
  AUTH_FAILURE:  { retryAfter: false, fallback: true  },
  QUOTA_EXCEEDED:{ retryAfter: false, fallback: true  },
  TIMEOUT:       { retryAfter: true,  fallback: true  },
  CONTENT_POLICY:{ retryAfter: false, fallback: false },
  NETWORK:       { retryAfter: true,  fallback: true  },
  INVALID_INPUT: { retryAfter: false, fallback: false },
}
```

### Fallback Chain Execution

```
API call attempt
    │
    ├─ Success → continue
    │
    └─ Error
        ├─ Classify error
        ├─ Log attempt to StepRun.attempts[]
        ├─ Emit 'stage:error' via Socket.IO
        │
        ├─ If retryable + retries < MAX_RETRIES:
        │   └─ Wait (exponential backoff) → retry same API
        │
        └─ If fallback available:
            ├─ Select next API from TASK_PRIORITY[task]
            ├─ If manual mode: emit options to frontend
            └─ If auto mode: attempt next API silently
                └─ If all APIs exhausted:
                    ├─ If stage is optional: skip → continue
                    └─ If stage is required: fail workflow
```

---

## Database Schema

The Prisma schema defines 5 core models:

```prisma
model Project {
  id          String    @id @default(uuid())
  name        String
  prompt      String
  config      Json      // duration, format, audience, audio options
  status      String    // pending | running | completed | failed
  createdAt   DateTime  @default(now())
  steps       StepRun[]
  assets      Asset[]
}

model StepRun {
  id           String   @id @default(uuid())
  projectId    String
  stageId      Int      // 1-7
  stageName    String
  status       String   // pending | running | completed | failed | skipped
  apiUsed      String?
  animationApi String?  // for stage 4
  musicApi     String?  // for stage 6
  output       Json?
  attempts     Json?    // array of attempt records
  startedAt    DateTime?
  completedAt  DateTime?
  project      Project  @relation(...)
}

model Asset {
  id          String   @id @default(uuid())
  projectId   String
  stepRunId   String?
  type        String   // image | audio | video
  subtype     String?  // narration | music | animation | final
  filename    String
  storagePath String
  storageUrl  String?
  sizeBytes   Int?
  duration    Float?
  metadata    Json?    // width, height, fps, bitrate, codec
  checksum    String?  // SHA-256
  createdAt   DateTime @default(now())
  project     Project  @relation(...)
}

model ApiUsageLog {
  id        String   @id @default(uuid())
  apiName   String
  taskType  String
  tokens    Int?
  cost      Float?
  latencyMs Int?
  status    String
  error     String?
  createdAt DateTime @default(now())
}

model ApiConfig {
  id        String   @id @default(uuid())
  apiName   String   @unique
  encrypted String   // AES-256-GCM encrypted key
  model     String?
  updatedAt DateTime @updatedAt
}
```

---

## Queue System

### Job Lifecycle

```
POST /api/workflow/start
    │
    ▼
QueueSystem.addJob(projectId, config)
    │
    ▼ (persisted in Bull/Redis or in-memory Map)
┌─────────────────────────────────────────────┐
│  Job: { id, projectId, status: 'pending' }  │
└─────────────────────────────────────────────┘
    │ (worker picks up)
    ▼
WorkflowExecutor.run(project, config)
    │
    ├── Updates job.status = 'active'
    ├── Runs all 7 stages sequentially
    │   (emitting Socket.IO events per stage)
    │
    ├─ Success: job.status = 'completed'
    └─ Failure: job.status = 'failed', job.error = ...
```

---

## Design Decisions

| Decision | Rationale |
|----------|-----------|
| **No ORM for SQLite in dev** | `better-sqlite3` is synchronous, zero-config, perfect for single-developer local use. Prisma is used for the schema definition but the adapter is swappable. |
| **In-memory queue fallback** | Bull requires Redis. An in-memory fallback ensures the app works locally without Redis, while production can switch to Redis by setting `REDIS_URL`. |
| **Vanilla JS frontend** | No framework means zero build tooling, instant load, easy modification. The project is already complex at the backend — keeping the frontend minimal reduces total complexity. |
| **S3-compatible storage abstraction** | `asset-storage.js` abstracts local vs S3. This makes local dev fast while allowing seamless production deployment to any S3-compatible service (AWS, MinIO, Cloudflare R2). |
| **AES-256-GCM in browser** | The Web Crypto API is native, zero-dependency, and the encryption happens before keys ever leave the browser. Even if localStorage is inspected, keys are not readable without the ENCRYPTION_SECRET from the server. |
| **Polling engine over webhooks** | Webhooks require a publicly accessible URL (not viable for local dev). The polling engine works everywhere and degrades gracefully. |
| **FFmpeg for compilation** | FFmpeg is the industry standard, handles all edge cases (variable frame rates, audio sync, format conversion), and runs locally — no per-minute API costs for compilation. |
