# Cost Estimation

Detailed breakdown of API costs for generating videos with VideoForge AI.

> **Note**: API pricing changes frequently. Always verify current pricing on each provider's website. All prices are in USD.

---

## Summary: Cost per Video

| Duration | Google Only | + Runway + Mureka | Full Stack Est. |
|----------|-------------|-------------------|----------------|
| 30s (4 scenes) | ~$0.10 | +$0.20 | ~$0.30 |
| 60s (8 scenes) | ~$0.18 | +$0.38 | ~$0.56 |
| 90s (12 scenes) | ~$0.26 | +$0.56 | ~$0.82 |
| 120s (15 scenes) | ~$0.33 | +$0.72 | ~$1.05 |
| 180s (23 scenes) | ~$0.49 | +$1.06 | ~$1.55 |
| 300s (38 scenes) | ~$0.80 | +$1.74 | ~$2.54 |
| 500s (63 scenes) | ~$1.32 | — (too expensive) | ~$4.00+ |
| 700s (88 scenes) | ~$1.84 | — | ~$5.60+ |

---

## Per-API Cost Breakdown

### Stage 1 & 2 — Google Gemini 2.0 Flash (Text)

| Metric | Rate |
|--------|------|
| Input tokens | $0.075 / 1M tokens |
| Output tokens | $0.30 / 1M tokens |
| Avg tokens per stage 1 | ~500 input + ~1,000 output |
| Avg tokens per stage 2 | ~1,500 input + ~2,000 output |
| **Cost per video (stages 1+2)** | **~$0.002** |

> Gemini Flash is extremely cost-efficient for text tasks.

### Stage 3 — Google Imagen 3

| Metric | Rate |
|--------|------|
| Per image (1024×1024) | $0.03 |
| Per image (aspect ratio variants) | $0.04 |
| **30s video (4 scenes)** | **~$0.12** |
| **60s video (8 scenes)** | **~$0.24** |
| **120s video (15 scenes)** | **~$0.45** |
| **300s video (38 scenes)** | **~$1.14** |

### Stage 3 (fallback) — OpenAI DALL-E 3

| Model | Size | Rate |
|-------|------|------|
| DALL-E 3 | 1024×1024 | $0.040 per image |
| DALL-E 3 | 1024×1792 | $0.080 per image |
| **60s video (8 scenes, 1024×1024)** | | **~$0.32** |

### Stage 3 (fallback) — Stable Diffusion XL (Stability AI)

| Metric | Rate |
|--------|------|
| Per image | $0.003 |
| **60s video (8 scenes)** | **~$0.024** |

> SDXL is 10x cheaper than Imagen — useful for high volume with acceptable quality trade-off.

### Stage 4 — Runway Gen-3 Turbo (Animation)

| Metric | Rate |
|--------|------|
| Per second of generated video | $0.05 |
| 5s clip per scene | $0.25 |
| **30s video (4 scenes × 5s clips)** | **~$1.00** |
| **60s video (8 scenes × 5s clips)** | **~$2.00** |
| **120s video (15 scenes × 5s clips)** | **~$3.75** |

> Animation is the most expensive stage. For budget-conscious projects, use "static" animation mode (free with FFmpeg).

### Stage 4 (fallback) — Pika Labs

| Plan | Price | Videos |
|------|-------|--------|
| Free | $0 | 50/month |
| Basic | $8/month | 250/month |
| Standard | $28/month | 1000/month |

> Per-video: approximately $0.03–$0.08 depending on plan.

### Stage 5 — Google Cloud TTS Neural2

| Metric | Rate |
|--------|------|
| Neural2 voices | $16 per 1M characters |
| Avg characters per 60s narration | ~600 chars |
| **60s video narration** | **~$0.01** |

### Stage 5 (fallback) — ElevenLabs

| Plan | Price | Characters |
|------|-------|-----------|
| Free | $0 | 10,000/month |
| Starter | $5/month | 30,000/month |
| Creator | $22/month | 100,000/month |

> Per 60s narration (~600 chars): approximately $0.003 on Creator plan.

### Stage 6 — Mureka (Music)

| Plan | Price | Credits | Minutes |
|------|-------|---------|---------|
| Free | $0 | 10 credits | ~10 min/month |
| Basic | $9.99/month | 100 credits | ~100 min/month |
| Pro | $29.99/month | 400 credits | ~400 min/month |

> 1 credit ≈ 1 minute of music. A 60s video costs ~1 credit.

### Stage 6 (fallback) — Udio

| Metric | Rate |
|--------|------|
| Free tier | ~10 songs/month |
| Paid | Contact for pricing |

### Stage 7 — FFmpeg Compilation

**Cost: $0** — runs locally, no API calls.

---

## Monthly Budget Scenarios

### Hobby Creator (10 videos/month)

| Video type | Count | Cost |
|------------|-------|------|
| 60s, Google + static images | 8 | $1.44 |
| 60s, Google + Runway | 2 | $5.12 |
| **Monthly total** | | **~$6.56** |

### Content Creator (100 videos/month)

| Video type | Count | Cost |
|------------|-------|------|
| 60s, Google + static | 70 | $12.60 |
| 60s, Google + Runway | 20 | $51.20 |
| 120s, Google + Runway | 10 | $43.80 |
| **Monthly total** | | **~$107.60** |

### Agency (500 videos/month)

| Video type | Count | Cost |
|------------|-------|------|
| 60s, Google + SDXL (budget) | 300 | $22.50 |
| 60s, Google + Imagen | 150 | $81.00 |
| 120s, full stack | 50 | $280.00 |
| **Monthly total** | | **~$383.50** |

---

## Cost Reduction Tips

1. **Use "Static" animation mode** — eliminates Runway/Pika costs entirely (saves $2+ per 60s video)

2. **Use Stable Diffusion XL for images** — 10x cheaper than Imagen with acceptable quality for many use cases

3. **Use Google TTS over ElevenLabs** — ~3x cheaper for most use cases, excellent quality

4. **Batch similar projects** — warm API connections reduce overhead latency and potential retry costs

5. **Cache expanded prompts** — if generating variations of the same video, reuse Stage 1 output

6. **Short videos for testing** — always test with 30s videos before committing to 300s+

7. **Monitor quota usage** — the API dashboard shows real-time usage to prevent surprise bills

---

## Free Tier Summary

| API | Free Monthly Allowance |
|-----|------------------------|
| Google Gemini 2.0 Flash | 15 req/min, 1500 req/day (generous) |
| Google Imagen 3 | No free tier (requires billing enabled) |
| Google Cloud TTS | 1 million characters/month |
| OpenAI | No free tier (credit system) |
| ElevenLabs | 10,000 characters/month |
| Runway | 25 runs/month |
| Pika Labs | 50 videos/month |
| Mureka | 10 credits/month |
| Stability AI (API) | No free tier |
| HuggingFace | Free for open models (rate limited) |

> **Fully free pipeline possible**: Gemini Flash (stages 1-2) + HuggingFace SDXL (stage 3, rate limited) + Google TTS free tier (stage 5) + Pika Labs free (stage 4) + Mureka free (stage 6) + FFmpeg (stage 7) = ~$0/month for low volume.
