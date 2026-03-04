<![CDATA[# VideoForge AI

<div align="center">

![VideoForge AI Banner](https://img.shields.io/badge/VideoForge_AI-v1.0.0-6366f1?style=for-the-badge&logo=film&logoColor=white)

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-4.x-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](CONTRIBUTING.md)
[![GitHub Issues](https://img.shields.io/github/issues/your-username/videoforge-ai?style=flat-square)](https://github.com/your-username/videoforge-ai/issues)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?style=flat-square&logo=docker&logoColor=white)](docker-compose.yml)

**AI-Powered Video Generation Pipeline — 7-Stage Multi-Agent Orchestrator**

[Quick Start](#-quick-start) · [Documentation](#-documentation) · [Architecture](#-architecture) · [API Reference](docs/API.md) · [Contributing](CONTRIBUTING.md)

---

*Generate complete AI videos from a single text prompt — images, narration, music, and final compilation fully orchestrated.*

</div>

---

## ✨ What is VideoForge AI?

VideoForge AI is a **production-grade, self-hosted AI video generation pipeline** that orchestrates multiple specialized AI agents to produce complete videos from a single text prompt. It supports 15+ AI API integrations with intelligent fallback, real-time WebSocket progress, and a beautiful web interface.

```
"A child discovering a magical forest" 
            ↓ (one click)
    ┌─────────────────────────┐
    │  Complete MP4 Video     │
    │  + narration.mp3        │
    │  + music.mp3            │
    └─────────────────────────┘
```

### 🎬 The 7-Stage Pipeline

| Stage | Agent | Primary API | Fallback |
|-------|-------|-------------|----------|
| 1. Prompt Expansion | OrchestratorAgent | Google Gemini 2.0 | GPT-4o, Claude 3.5 |
| 2. Storyboard | StoryboardAgent | Google Gemini 2.0 | Claude 3.5, GPT-4o |
| 3. Image Generation | ImageAgent | Google Imagen 3 | DALL-E 3, Stable Diffusion |
| 4. Animation | AnimationAgent | Runway Gen-3 | Pika Labs |
| 5. Narration | NarrationAgent | Google Cloud TTS | ElevenLabs, OpenAI TTS |
| 6. Music | MusicAgent | Mureka | Udio |
| 7. Compilation | CompilerAgent | FFmpeg (local) | — |

---

## 🚀 Quick Start

### Prerequisites

- Node.js 18+ ([download](https://nodejs.org))
- FFmpeg ([download](https://ffmpeg.org/download.html))
- At minimum: a **Google Cloud API key** (covers stages 1, 2, 3, 5)

### 1-minute setup

```bash
# Clone the repository
git clone https://github.com/your-username/videoforge-ai.git
cd videoforge-ai

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your API keys (at minimum: GOOGLE_API_KEY)

# Start the server
npm start

# Open in browser
open http://localhost:3000
```

### With Docker (recommended)

```bash
git clone https://github.com/your-username/videoforge-ai.git
cd videoforge-ai

# Copy and configure environment
cp .env.example .env
nano .env  # Add your API keys

# Start all services
docker-compose -f docker-compose.dev.yml up -d

# Open in browser
open http://localhost:3000
```

---

## 🎯 Key Features

### Multi-Agent Architecture
- **7 specialized agents** — each stage has a dedicated agent with a clear responsibility
- **Intelligent fallback** — if the primary API fails, automatically tries the next one
- **Manual override** — change API for any individual stage before or during execution

### Supported Video Parameters

| Parameter | Options |
|-----------|---------|
| **Format** | 16:9 · 9:16 · 1:1 · 4:3 |
| **Duration** | 30s · 60s · 90s · 120s · 180s · 300s · 500s · 700s |
| **Animation** | Static (images) · Dynamic (animated clips) |
| **Audio** | Narration · Background Music · Both · None |
| **Audience** | Children (4–12) · Teenagers (13–18) · Adults (18+) |

### Production Features
- 🔒 **Encrypted API key storage** — AES-256-GCM, never stored in plaintext
- 📡 **Real-time WebSocket** — live progress updates via Socket.IO
- 🔁 **Retry + backoff** — exponential backoff, configurable max retries
- 📋 **Job queue** — persistent processing queue (Bull + Redis / in-memory fallback)
- 📊 **Quota monitoring** — tracks API usage per key, warns before hitting limits
- 📁 **Asset management** — automatic download, integrity check, local storage
- 🐳 **Docker ready** — one-command start with PostgreSQL + Redis

---

## 🏗 Architecture

```
videoforge-ai/
├── server.js                    ← Express + Socket.IO entry point
├── public/                      ← Frontend SPA (vanilla JS)
│   ├── index.html               ← Main application shell
│   ├── auth.html                ← API key configuration
│   ├── app.js                   ← SPA router and controller
│   ├── workflow-client.js       ← WebSocket workflow engine
│   ├── api-selector.js          ← Type-guarded API selection UI
│   ├── audience-selector.js     ← Audience-driven style system
│   ├── workflow-status-monitor  ← Async step polling
│   └── asset-preview.js         ← Audio/video player components
├── src/
│   ├── services/                ← Core business logic
│   │   ├── google-service.js    ← Gemini + Imagen + TTS + Vision
│   │   ├── mureka-service.js    ← Instrumental music generation
│   │   ├── runway-service.js    ← Video animation (primary)
│   │   ├── pika-service.js      ← Video animation (fallback)
│   │   ├── workflow-executor.js ← 7-stage pipeline runner
│   │   ├── asset-storage.js     ← Local + S3 storage abstraction
│   │   └── queue-system.js      ← Job queue management
│   ├── integrations/            ← 15+ API integrations
│   │   ├── google-gemini.js
│   │   ├── google-imagen.js
│   │   ├── elevenlabs-tts.js
│   │   ├── anthropic-claude.js
│   │   ├── stability-ai.js
│   │   └── ... (10 more)
│   ├── routes/                  ← Express route handlers
│   │   ├── workflow.js          ← POST /api/workflow/step[1-7]
│   │   ├── assets.js            ← GET/DELETE /api/assets/:id
│   │   ├── api-config.js        ← CRUD /api/config
│   │   └── projects.js          ← CRUD /api/projects
│   ├── middleware/              ← Auth, rate limiting, logging
│   ├── utils/                   ← Crypto, polling engine, quotas
│   ├── database/                ← Asset handlers + DB manager
│   └── constants/               ← API endpoints registry
├── prisma/
│   └── schema.prisma            ← Database schema
├── tests/
│   └── integration/             ← Integration tests with mocks
├── docs/                        ← Extended documentation
└── examples/                    ← Ready-to-use project examples
```

### Data Flow

```
User Prompt
    │
    ▼
┌─────────────────────────────────────────────────────────────────┐
│  Stage 1: Prompt Expansion (Gemini 2.0)                        │
│  Input: "A child in a forest" → Output: storyboard.json (500w) │
└─────────────────────────────┬───────────────────────────────────┘
                              │
    ▼
┌─────────────────────────────────────────────────────────────────┐
│  Stage 2: Storyboard (Gemini 2.0)                              │
│  Calculates N scenes (duration ÷ 8s) → detailed scene array    │
└─────────────────────────────┬───────────────────────────────────┘
                              │
    ▼
┌─────────────────────────────────────────────────────────────────┐
│  Stage 3: Image Generation (Imagen 3) — parallel per scene     │
│  Each scene → scene_[N].png → uploads/images/[projectId]/      │
└──────────┬──────────────────┬──────────────────────────────────┘
           │                  │
    ▼ (dynamic)         ▼ (narration)
┌──────────────┐   ┌──────────────────────────────────────────────┐
│  Stage 4:    │   │  Stage 5: Narration (Google TTS)            │
│  Animation   │   │  Script → SSML → narration.mp3              │
│  (Runway/Pika│   └────────────────────────────────────────────┬─┘
│  → .mp4)     │                                                 │
└──────┬───────┘                    ▼                            │
       │                 ┌──────────────────────────────────┐    │
       │                 │  Stage 6: Music (Mureka)         │    │
       │                 │  Prompt → polling → music.mp3    │    │
       │                 └──────────────────┬───────────────┘    │
       │                                    │                    │
       └────────────────────────────────────┼────────────────────┘
                                            │
    ▼
┌─────────────────────────────────────────────────────────────────┐
│  Stage 7: FFmpeg Compilation                                   │
│  images/animations + narration + music → video_final.mp4       │
│  Outputs: video_final.mp4 · narration.mp3 · music.mp3         │
└─────────────────────────────────────────────────────────────────┘
```

---

## 🔑 API Coverage

### Google (covers 5/7 stages solo)

| API | Stage | Notes |
|-----|-------|-------|
| Gemini 2.0 Flash | 1, 2 | Text + multimodal, JSON output |
| Imagen 3 | 3 | Via Vertex AI, requires billing |
| Cloud TTS Neural2 | 5 | 100+ voices, SSML support |
| Cloud Vision | QC | Safe search + quality analysis |

### External (remaining stages)

| API | Stage | Free Tier |
|-----|-------|-----------|
| Runway Gen-3 | 4 | 25 runs/month |
| Pika Labs | 4 (fallback) | 50 videos/month |
| Mureka | 6 | 10 credits/month |
| Udio | 6 (fallback) | Limited |
| ElevenLabs | 5 (fallback) | 10k chars/month |

> **Minimum viable setup**: Only a Google Cloud API key is required to run stages 1–3 and 5. Stages 4 and 6 are optional and skip gracefully.

---

## 📚 Documentation

| Document | Description |
|----------|-------------|
| [INSTALLATION.md](INSTALLATION.md) | Detailed setup for Windows/Mac/Linux |
| [SETUP_APIS.md](SETUP_APIS.md) | How to obtain each API key |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Technical architecture deep-dive |
| [docs/API.md](docs/API.md) | All REST endpoints with examples |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production deployment guide |
| [docs/COST_ESTIMATION.md](docs/COST_ESTIMATION.md) | Cost per video by API combination |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Common issues and solutions |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute |
| [ROADMAP.md](ROADMAP.md) | Planned features |

---

## 🧪 Running Tests

```bash
# Test all API connections
npm run test:apis

# Run integration tests (with mocks)
npm run test:integration

# Run all tests
npm test

# Check a single API
node run-tests.js --api google
```

---

## 🐳 Docker

```bash
# Development (with hot-reload)
docker-compose -f docker-compose.dev.yml up -d

# Production
docker-compose up -d

# View logs
docker-compose logs -f app

# Stop all services
docker-compose down
```

---

## 🤝 Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

```bash
# 1. Fork the repository
# 2. Create a feature branch
git checkout -b feature/add-new-api-integration

# 3. Make your changes
# 4. Run tests
npm test

# 5. Commit with conventional commits
git commit -m "feat: add Kling AI as animation fallback"

# 6. Push and open a Pull Request
git push origin feature/add-new-api-integration
```

---

## 📊 Cost Estimation (per video)

| Duration | Google Only | + Runway | + Mureka | Full Stack |
|----------|-------------|----------|----------|------------|
| 30s | ~$0.12 | +$0.10 | +$0.10 | ~$0.32 |
| 60s | ~$0.22 | +$0.20 | +$0.20 | ~$0.62 |
| 120s | ~$0.40 | +$0.40 | +$0.20 | ~$1.00 |
| 300s | ~$0.90 | +$1.00 | +$0.40 | ~$2.30 |

> See [docs/COST_ESTIMATION.md](docs/COST_ESTIMATION.md) for detailed breakdown.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).

---

<div align="center">

**Built with ❤️ using Google Gemini, Imagen, Runway, Mureka, FFmpeg and many more.**

[⭐ Star this repo](https://github.com/your-username/videoforge-ai) · [🐛 Report a bug](https://github.com/your-username/videoforge-ai/issues/new?template=bug_report.md) · [💡 Request a feature](https://github.com/your-username/videoforge-ai/issues/new?template=feature_request.md)

</div>
]]>
