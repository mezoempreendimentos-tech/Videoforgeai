# Roadmap

This document outlines the planned features and improvements for VideoForge AI.

> **Status legend**: 🔵 Planned · 🟡 In Progress · ✅ Shipped · ❌ Cancelled

---

## v1.1.0 — Enhanced Animation & Music

**Target: Q2 2025**

| Feature | Status | Notes |
|---------|--------|-------|
| Kling AI integration as animation provider | 🔵 Planned | High quality, competitive pricing |
| Stable Video Diffusion (Stability AI) | 🔵 Planned | Self-hostable option |
| HeyGen integration for avatar-based narration | 🔵 Planned | Talking head avatar overlay |
| AIVA integration for music generation | 🔵 Planned | Classical and cinematic focus |
| Suno AI as music fallback | 🔵 Planned | Popular model |
| Multi-language narration selection UI | 🔵 Planned | Language picker in creation form |
| Music stem separation (vocals/instruments) | 🔵 Planned | Via Demucs |

---

## v1.2.0 — Project Management & Collaboration

**Target: Q3 2025**

| Feature | Status | Notes |
|---------|--------|-------|
| Project versioning (save/restore checkpoints) | 🔵 Planned | Branch any completed stage |
| Team collaboration (shared projects) | 🔵 Planned | Requires auth system |
| User authentication (local accounts) | 🔵 Planned | bcrypt + JWT |
| Role-based access (viewer / editor / admin) | 🔵 Planned | |
| Project sharing via public link | 🔵 Planned | Read-only view |
| Comments on pipeline stages | 🔵 Planned | Review workflow |
| Batch project generation | 🔵 Planned | Run N projects from a CSV of prompts |

---

## v1.3.0 — Advanced Video Features

**Target: Q3 2025**

| Feature | Status | Notes |
|---------|--------|-------|
| Subtitle/caption generation | 🔵 Planned | Whisper transcription → SRT → burned in |
| Custom intro/outro templates | 🔵 Planned | Configurable branded endcards |
| B-roll overlay support | 🔵 Planned | Insert stock footage between scenes |
| Picture-in-picture (narrator face) | 🔵 Planned | Webcam or avatar overlay |
| Custom watermark / logo overlay | 🔵 Planned | Branding option |
| Chapter markers for long videos | 🔵 Planned | Auto-generated from storyboard |
| Multiple audio tracks (language dubs) | 🔵 Planned | Generate N narration languages |

---

## v1.4.0 — Intelligence & Automation

**Target: Q4 2025**

| Feature | Status | Notes |
|---------|--------|-------|
| Automatic style detection from reference images | 🔵 Planned | Upload reference → extract style → apply |
| Smart prompt improvement suggestions | 🔵 Planned | Gemini analyzes prompt quality before start |
| Content moderation gate | 🔵 Planned | Vision API safety check on every image |
| Quality score per generated image | 🔵 Planned | Auto-regenerate low-score images |
| Script coherence check between scenes | 🔵 Planned | Detect continuity errors |
| Auto audience detection from prompt | 🔵 Planned | No need to manually select audience |
| Budget enforcement (max cost per video) | 🔵 Planned | Stops execution if projected cost exceeds limit |

---

## v2.0.0 — Platform Features

**Target: 2026**

| Feature | Status | Notes |
|---------|--------|-------|
| Cloud-hosted SaaS version | 🔵 Planned | Managed hosting with no local setup |
| Subscription billing (Stripe) | 🔵 Planned | For SaaS version |
| API access for programmatic use | 🔵 Planned | REST + webhook output |
| Video template library | 🔵 Planned | Pre-built templates per niche |
| Marketplace for community prompts | 🔵 Planned | Share / sell prompt packs |
| Analytics dashboard | 🔵 Planned | Cost tracking, quality scores, usage trends |
| CDN delivery for generated videos | 🔵 Planned | Global edge distribution |
| Mobile app (React Native) | 🔵 Planned | iOS + Android |

---

## Community Requests

These features were requested by the community and are under consideration:

| Feature | Votes | Status |
|---------|-------|--------|
| Support for custom LoRA models (Stable Diffusion) | — | 🔵 Considering |
| Local LLM support (Ollama, LM Studio) | — | 🔵 Considering |
| Export to After Effects / Premiere project | — | 🔵 Considering |
| Shorts / Reels auto-format (9:16 optimized) | — | 🔵 Considering |
| Frame interpolation (24fps → 60fps) | — | 🔵 Considering |
| Audio ducking (music fades under narration) | — | 🔵 Considering |

---

## How to Influence the Roadmap

1. **Vote on features** — comment "+1" on existing issues
2. **Open a feature request** — use the [feature request template](https://github.com/your-username/videoforge-ai/issues/new?template=feature_request.md)
3. **Contribute directly** — see [CONTRIBUTING.md](CONTRIBUTING.md) to implement a planned feature

---

*Last updated: January 2025*
