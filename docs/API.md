# API Reference

Complete documentation of all VideoForge AI REST endpoints and WebSocket events.

**Base URL**: `http://localhost:3000/api`  
**Content-Type**: `application/json`  
**Authentication**: API keys via `X-VF-Keys` header (AES-256-GCM encrypted blob)

---

## Table of Contents

- [Health Check](#health-check)
- [Workflow Endpoints](#workflow-endpoints)
- [Asset Endpoints](#asset-endpoints)
- [API Configuration](#api-configuration)
- [API Status](#api-status)
- [Projects](#projects)
- [WebSocket Events](#websocket-events)
- [Error Responses](#error-responses)

---

## Health Check

### `GET /health`

Check server status. No authentication required.

**Response**
```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime": 3600,
  "timestamp": "2025-01-15T12:00:00.000Z"
}
```

---

## Workflow Endpoints

### `POST /api/workflow/start`

Start a new video generation workflow.

**Request Body**
```json
{
  "projectId": "550e8400-e29b-41d4-a716-446655440000",
  "config": {
    "prompt": "A child discovering a magical forest",
    "duration": 60,
    "format": "16:9",
    "audience": "children",
    "animation": "dynamic",
    "audio": {
      "narration": true,
      "music": true
    },
    "mode": "manual"
  },
  "apiSelections": {
    "step1": "google-gemini",
    "step2": "google-gemini",
    "step3": "google-imagen",
    "step4": "runway",
    "step5": "google-tts",
    "step6": "mureka",
    "step7": "ffmpeg"
  }
}
```

**Response `202 Accepted`**
```json
{
  "jobId": "job_abc123",
  "projectId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "queued",
  "estimatedDuration": 420,
  "websocketChannel": "/workflow/550e8400-e29b-41d4-a716-446655440000"
}
```

---

### `POST /api/workflow/step1`

Execute Stage 1 (Prompt Expansion) individually.

**Request Body**
```json
{
  "projectId": "uuid",
  "prompt": "A child discovering a magical forest",
  "audience": "children",
  "duration": 60,
  "apiOverride": "google-gemini"
}
```

**Response `200 OK`**
```json
{
  "stepRunId": "uuid",
  "stageId": 1,
  "apiUsed": "google-gemini",
  "output": {
    "expandedPrompt": "In a sun-dappled ancient forest where the trees whisper secrets...",
    "theme": "discovery and wonder",
    "tone": "magical, warm, adventurous",
    "visualStyle": "soft watercolor illustration with warm golden hour lighting",
    "characters": [{ "name": "Lily", "age": 8, "description": "..." }],
    "settings": ["ancient forest", "hidden clearing", "crystal stream"],
    "conflict": "Finding the courage to venture deeper into the unknown",
    "resolution": "Discovering a community of magical creatures who become friends"
  },
  "latencyMs": 1240
}
```

---

### `POST /api/workflow/step2`

Execute Stage 2 (Storyboard Generation).

**Request Body**
```json
{
  "projectId": "uuid",
  "expandedPrompt": { "...output from step 1..." },
  "duration": 60,
  "format": "16:9"
}
```

**Response `200 OK`**
```json
{
  "stepRunId": "uuid",
  "stageId": 2,
  "apiUsed": "google-gemini",
  "output": {
    "sceneCount": 8,
    "secondsPerScene": 7.5,
    "scenes": [
      {
        "sceneNumber": 1,
        "duration": 7.5,
        "description": "Wide establishing shot of ancient forest at golden hour...",
        "composition": "Rule of thirds, trees framing center path",
        "lighting": "Warm golden hour, dappled light through canopy",
        "colorPalette": ["#F4A261", "#2A9D8F", "#264653"],
        "cameraMovement": "Slow zoom in",
        "narrationCue": "Once upon a time, in a forest older than memory..."
      }
    ]
  }
}
```

---

### `POST /api/workflow/step3`

Execute Stage 3 (Image Generation). Processes all scenes concurrently.

**Request Body**
```json
{
  "projectId": "uuid",
  "scenes": [{ "...scene array from step 2..." }],
  "style": "watercolor illustration",
  "audience": "children",
  "format": "16:9",
  "apiOverride": "google-imagen"
}
```

**Response `200 OK`**
```json
{
  "stepRunId": "uuid",
  "stageId": 3,
  "apiUsed": "google-imagen",
  "output": {
    "images": [
      {
        "sceneNumber": 1,
        "assetId": "uuid",
        "filename": "scene_1.png",
        "url": "/api/assets/uuid",
        "width": 1920,
        "height": 1080,
        "sizeBytes": 2457600
      }
    ],
    "totalImages": 8,
    "failedImages": 0
  }
}
```

---

### `POST /api/workflow/step4`

Execute Stage 4 (Animation). Job-based, returns immediately with jobId.

**Request Body**
```json
{
  "projectId": "uuid",
  "scenes": [{ "..." }],
  "imageAssets": [{ "sceneNumber": 1, "assetId": "uuid" }],
  "animationStyle": "dynamic",
  "secondsPerScene": 7.5,
  "apiOverride": "runway"
}
```

**Response `202 Accepted`**
```json
{
  "jobId": "job_step4_uuid",
  "stageId": 4,
  "status": "processing",
  "apiUsed": "runway",
  "pollUrl": "/api/workflow/step4/uuid/status",
  "estimatedWaitSeconds": 120
}
```

### `GET /api/workflow/step4/:projectId/status`

Poll animation job status.

**Response `200 OK`**
```json
{
  "status": "processing",
  "completedScenes": 3,
  "totalScenes": 8,
  "percent": 37.5,
  "estimatedRemainingSeconds": 75,
  "completedAssets": [
    { "sceneNumber": 1, "assetId": "uuid", "url": "/api/assets/uuid" }
  ]
}
```

---

### `POST /api/workflow/step5`

Execute Stage 5 (Narration TTS).

**Request Body**
```json
{
  "projectId": "uuid",
  "script": "Once upon a time, in a forest older than memory...",
  "scenes": [{ "narrationCue": "..." }],
  "voice": "en-US-Neural2-F",
  "language": "en-US",
  "apiOverride": "google-tts"
}
```

**Response `200 OK`**
```json
{
  "stepRunId": "uuid",
  "stageId": 5,
  "apiUsed": "google-tts",
  "output": {
    "assetId": "uuid",
    "filename": "narration.mp3",
    "url": "/api/assets/uuid",
    "duration": 58.4,
    "sizeBytes": 934912
  }
}
```

---

### `POST /api/workflow/step6`

Execute Stage 6 (Music Generation). Job-based.

**Request Body**
```json
{
  "projectId": "uuid",
  "prompt": "Magical forest adventure, warm orchestral, whimsical and wonder-filled",
  "duration": 60,
  "audience": "children",
  "mood": "wonder",
  "apiOverride": "mureka"
}
```

**Response `202 Accepted`**
```json
{
  "jobId": "job_step6_uuid",
  "stageId": 6,
  "status": "processing",
  "apiUsed": "mureka",
  "pollUrl": "/api/workflow/step6/uuid/status",
  "estimatedWaitSeconds": 45
}
```

---

### `POST /api/workflow/step7`

Execute Stage 7 (Final Compilation with FFmpeg).

**Request Body**
```json
{
  "projectId": "uuid",
  "imageAssets": [{ "sceneNumber": 1, "assetId": "uuid" }],
  "animationAssets": [{ "sceneNumber": 1, "assetId": "uuid" }],
  "narrationAssetId": "uuid",
  "musicAssetId": "uuid",
  "config": {
    "format": "16:9",
    "duration": 60,
    "animation": "dynamic",
    "audio": { "narration": true, "music": true },
    "musicVolume": 0.3,
    "narrationVolume": 0.9
  }
}
```

**Response `200 OK`**
```json
{
  "stepRunId": "uuid",
  "stageId": 7,
  "output": {
    "videoAssetId": "uuid",
    "narrationAssetId": "uuid",
    "musicAssetId": "uuid",
    "videoUrl": "/api/assets/uuid",
    "narrationUrl": "/api/assets/uuid",
    "musicUrl": "/api/assets/uuid",
    "videoDuration": 60.0,
    "videoSizeBytes": 52428800
  }
}
```

---

### `POST /api/workflow/approve/:stepRunId`

Approve a completed stage (in manual mode).

**Response `200 OK`**
```json
{ "approved": true, "nextStage": 2 }
```

### `POST /api/workflow/skip/:stepRunId`

Skip a stage.

**Request Body**
```json
{ "reason": "API unavailable, continuing without animation" }
```

**Response `200 OK`**
```json
{ "skipped": true, "stageId": 4, "nextStage": 5 }
```

### `POST /api/workflow/retry/:stepRunId`

Retry a failed stage, optionally with a different API.

**Request Body**
```json
{ "apiOverride": "pika" }
```

---

## Asset Endpoints

### `GET /api/assets/:id`

Stream or serve an asset file.

**Query Parameters**
- `download=true` — force download with Content-Disposition header

**Response**: File stream (appropriate Content-Type for image/audio/video)

### `GET /api/assets`

List all assets for a project.

**Query Parameters**
- `projectId` (required)
- `type` — filter by `image`, `audio`, `video`
- `subtype` — filter by `narration`, `music`, `animation`, `final`

**Response `200 OK`**
```json
{
  "assets": [
    {
      "id": "uuid",
      "type": "image",
      "subtype": "scene",
      "filename": "scene_1.png",
      "url": "/api/assets/uuid",
      "sizeBytes": 2457600,
      "metadata": { "width": 1920, "height": 1080 },
      "createdAt": "2025-01-15T12:00:00.000Z"
    }
  ],
  "total": 12
}
```

### `DELETE /api/assets/:id`

Delete an asset (removes from storage and database).

**Response `200 OK`**
```json
{ "deleted": true, "id": "uuid" }
```

---

## API Configuration

### `GET /api/config`

Get current API configuration (returns masked keys).

**Response `200 OK`**
```json
{
  "apis": {
    "google-gemini": { "configured": true, "model": "gemini-2.0-flash-exp" },
    "runway": { "configured": false },
    "mureka": { "configured": true, "model": "v1" }
  }
}
```

### `POST /api/config`

Save an API key.

**Request Body**
```json
{
  "apiName": "google-gemini",
  "encryptedKey": "<AES-256-GCM blob from browser>",
  "model": "gemini-2.0-flash-exp"
}
```

### `DELETE /api/config/:apiName`

Remove an API key.

---

## API Status

### `GET /api/status`

Check connectivity status for all configured APIs.

**Response `200 OK`**
```json
{
  "timestamp": "2025-01-15T12:00:00.000Z",
  "apis": {
    "google-gemini":  { "ok": true,  "latencyMs": 243, "status": "healthy" },
    "google-imagen":  { "ok": true,  "latencyMs": 318, "status": "healthy" },
    "google-tts":     { "ok": true,  "latencyMs": 180, "status": "healthy" },
    "elevenlabs":     { "ok": false, "latencyMs": null, "error": "Unauthorized" },
    "runway":         { "ok": true,  "latencyMs": 520, "status": "healthy" },
    "mureka":         { "ok": true,  "latencyMs": 290, "status": "healthy" }
  }
}
```

### `POST /api/test-api/:apiId`

Test a specific API with a provided key.

**Request Body**
```json
{ "apiKey": "your-api-key" }
```

**Response `200 OK`**
```json
{
  "ok": true,
  "latencyMs": 243,
  "apiId": "google-gemini",
  "capabilities": ["text", "multimodal"]
}
```

---

## Projects

### `GET /api/projects`

List all projects.

**Query Parameters**
- `status` — filter by `pending`, `running`, `completed`, `failed`
- `limit` — default 20
- `offset` — default 0

### `POST /api/projects`

Create a new project.

**Request Body**
```json
{
  "name": "Magical Forest Story",
  "prompt": "A child discovering a magical forest",
  "config": { "duration": 60, "format": "16:9", "audience": "children" }
}
```

### `GET /api/projects/:id`

Get project details including all step runs and assets.

### `DELETE /api/projects/:id`

Delete a project and all its assets.

---

## WebSocket Events

Connect via Socket.IO: `io('http://localhost:3000')`

### Server → Client Events

| Event | Payload | Description |
|-------|---------|-------------|
| `stage:start` | `{ stageId, stageName, apiName, projectId }` | Stage beginning |
| `stage:progress` | `{ stageId, percent, message, eta, projectId }` | Progress update |
| `stage:complete` | `{ stageId, output, assetIds, latencyMs }` | Stage finished |
| `stage:error` | `{ stageId, error, retryCount, fallbackOptions }` | Stage failed |
| `stage:waiting` | `{ stageId, reason: 'approval', output }` | Awaiting approval |
| `stage:skipped` | `{ stageId, reason }` | Stage was skipped |
| `workflow:done` | `{ projectId, assets, totalDuration }` | All stages complete |
| `workflow:failed` | `{ projectId, stageId, error }` | Unrecoverable failure |
| `api:fallback` | `{ stageId, failedApi, tryingApi }` | Switching APIs |

### Client → Server Events

| Event | Payload | Description |
|-------|---------|-------------|
| `approve:stage` | `{ stepRunId, projectId }` | Approve and continue |
| `retry:stage` | `{ stepRunId, apiOverride? }` | Retry with optional API |
| `skip:stage` | `{ stepRunId, reason }` | Skip this stage |
| `cancel:workflow` | `{ projectId }` | Cancel running workflow |

---

## Error Responses

All errors follow this format:

```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Google Imagen API rate limit exceeded. Retry after 60 seconds.",
    "api": "google-imagen",
    "retryAfter": 60,
    "fallbackAvailable": true,
    "fallbackOptions": ["openai-dalle", "stability-ai"]
  }
}
```

### Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `AUTH_FAILURE` | 401 | Invalid or missing API key |
| `RATE_LIMIT_EXCEEDED` | 429 | API rate limit hit |
| `QUOTA_EXCEEDED` | 429 | Monthly/daily quota exhausted |
| `CONTENT_POLICY` | 422 | Content rejected by API safety filters |
| `TIMEOUT` | 504 | API call timed out |
| `NETWORK_ERROR` | 502 | Could not reach the API |
| `INVALID_INPUT` | 400 | Invalid request parameters |
| `ASSET_NOT_FOUND` | 404 | Requested asset does not exist |
| `PROJECT_NOT_FOUND` | 404 | Project ID not found |
| `WORKFLOW_CONFLICT` | 409 | Workflow already running for this project |
