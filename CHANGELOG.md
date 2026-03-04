# Changelog

All notable changes to VideoForge AI are documented here.

This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) and [Conventional Commits](https://www.conventionalcommits.org/).

## [Unreleased]

> Changes staged for the next release.

---

## [1.0.0] — 2025-01-01

### 🎉 Initial Release

This is the first public release of VideoForge AI — a complete 7-stage AI video generation pipeline.

### Added

#### Core Architecture
- Multi-agent orchestration system with 7 specialized pipeline stages
- Modular service architecture (services / integrations / routes / middleware / utils)
- Real-time WebSocket communication via Socket.IO for live pipeline progress
- Job queue system with Bull (Redis) + in-memory fallback for local development

#### Stage 1 — Prompt Expansion
- Google Gemini 2.0 Flash as primary agent
- Expands short prompts into fully detailed narratives (500–1000 words)
- JSON-structured output: theme, tone, visual style, characters, conflict, resolution
- Fallback to Claude 3.5 Sonnet and GPT-4o

#### Stage 2 — Storyboard Generation
- Automatic scene count calculation (duration ÷ 8 seconds per scene)
- Detailed per-scene descriptions with composition, lighting, and color palette
- Consistency enforcer for characters and visual style across all scenes
- Storyboard output: `storyboard.json` with full scene array

#### Stage 3 — Image Generation
- Google Imagen 3 via Vertex AI as primary
- Highly detailed prompts per scene including artistic style, composition, and mood
- Concurrent image generation (configurable parallelism)
- Fallback to DALL-E 3, Stable Diffusion XL, and HuggingFace models

#### Stage 4 — Video Animation (Optional)
- Runway Gen-3 Turbo as primary animation engine
- Pika Labs as automatic fallback
- Scene-by-scene animation with configurable duration
- Graceful skip: if both APIs fail, uses static images

#### Stage 5 — Narration (Optional)
- Google Cloud Text-to-Speech Neural2 as primary
- SSML-enhanced synthesis for natural prosody
- 100+ voices across 40+ languages
- ElevenLabs as fallback with expressive multilingual voices
- Script segmentation synchronized with scene timing

#### Stage 6 — Music Generation (Optional)
- Mureka as primary instrumental music generator
- Audience-aware prompt generation (children / teenagers / adults)
- Multi-track generation for videos longer than 300 seconds
- Udio as automatic fallback
- FFmpeg audio stitching for multi-track outputs

#### Stage 7 — Final Compilation
- FFmpeg-based video compilation (local, no API cost)
- Three output files: `video_final.mp4`, `narration.mp3`, `music.mp3`
- Supports all four aspect ratios: 16:9, 9:16, 1:1, 4:3
- Audio mixing with configurable levels

#### API Integration Layer
- 15+ API integrations: Google (Gemini, Imagen, TTS, Vision), OpenAI (GPT-4o, DALL-E 3, TTS), Anthropic (Claude 3.5), ElevenLabs, Runway, Pika Labs, Mureka, Udio, Stability AI, Replicate, HuggingFace
- Type guard system: enforces API-to-task compatibility (prevents using TTS APIs for image generation, etc.)
- Intelligent fallback chain per task type
- Cost and reliability metadata per API for UI display

#### Security & Configuration
- AES-256-GCM encryption for API keys (Web Crypto API in browser)
- Keys never stored in plaintext in localStorage or server logs
- Per-request decryption via `X-VF-Keys` header
- Rate limiting (per IP) via `express-rate-limit`
- Security headers via `helmet`

#### Asset Management
- Automatic download and local storage of all generated assets
- SHA-256 checksum validation for integrity
- FFprobe metadata extraction (resolution, fps, codec, duration, bitrate)
- Asset CRUD API with streaming support for large files
- Optional S3-compatible cloud storage

#### Frontend (SPA)
- 5-view single-page application (no framework, vanilla JS)
- Real-time pipeline visualization with per-stage status
- API selector with type guards and cost/speed comparison cards
- Audience selector (Children / Teenagers / Adults) with dynamic CSS theming
- Manual approval gates between pipeline stages
- Attempt history visualization with retry/skip options
- Responsive: 320px (mobile) → 1920px (desktop)
- Dark theme with cinematographic color palette

#### DevOps & Documentation
- Docker support: `Dockerfile`, `docker-compose.yml`, `docker-compose.dev.yml`
- GitHub Actions CI workflow
- Issue templates: bug report, feature request, API integration request
- Complete documentation: README, INSTALLATION, ARCHITECTURE, CONTRIBUTING, SETUP_APIS
- Cost estimation guide per API combination and video duration
- Troubleshooting guide with 20+ common issues

---

## Version History Overview

| Version | Date | Highlights |
|---------|------|-----------|
| 1.0.0 | 2025-01-01 | Initial public release — complete 7-stage pipeline |

---

[Unreleased]: https://github.com/your-username/videoforge-ai/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/your-username/videoforge-ai/releases/tag/v1.0.0
