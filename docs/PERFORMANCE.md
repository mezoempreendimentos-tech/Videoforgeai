# Performance Guide

Benchmarks, bottlenecks, and optimization strategies for VideoForge AI.

---

## Pipeline Execution Times (Benchmarks)

All benchmarks measured on a 4-core VPS (8 GB RAM) with good internet connection.

### 60s video — Google stack + Runway + Mureka

| Stage | API | Avg Time |
|-------|-----|---------|
| 1. Prompt Expansion | Gemini 2.0 Flash | 3–5s |
| 2. Storyboard | Gemini 2.0 Flash | 5–10s |
| 3. Images (8 scenes) | Imagen 3 (concurrent) | 25–45s |
| 4. Animation (8 clips) | Runway Gen-3 | 4–8 min |
| 5. Narration | Google TTS | 3–7s |
| 6. Music | Mureka | 30–90s |
| 7. Compilation | FFmpeg | 10–20s |
| **Total (dynamic + full audio)** | | **~6–11 min** |
| **Total (static images + full audio)** | | **~1–2 min** |

### By video duration

| Duration | Scenes | Stage 3 | Stage 4 | Total (full) | Total (static) |
|----------|--------|---------|---------|-------------|----------------|
| 30s | 4 | 15–25s | 2–4 min | 4–7 min | 45–90s |
| 60s | 8 | 25–45s | 4–8 min | 6–11 min | 1–2 min |
| 120s | 15 | 45–90s | 8–15 min | 12–20 min | 2–4 min |
| 300s | 38 | 2–4 min | 20–38 min | 30–50 min | 5–10 min |
| 700s | 88 | 4–8 min | 45–90 min | 60–100 min | 12–20 min |

> **Key insight**: Animation (Stage 4) is the dominant bottleneck for long videos. For 300s+ videos in production, either use static mode or plan for 30–60 minute runs.

---

## Configuration Levers

### `CONCURRENT_IMAGE_GENERATION` (default: 3)

Controls how many images are generated simultaneously in Stage 3.

```env
CONCURRENT_IMAGE_GENERATION=5   # Faster, but risks rate limiting
CONCURRENT_IMAGE_GENERATION=2   # Slower, stays well within rate limits
```

> Imagen 3 rate limit: 60 requests/minute. With 3 concurrent and ~15s per image, you use ~12 req/min — safe headroom.

### `CONCURRENT_ANIMATION_SCENES` (default: 2)

Controls how many animation jobs are submitted to Runway simultaneously.

```env
CONCURRENT_ANIMATION_SCENES=3   # Submit 3 at once, poll all in parallel
CONCURRENT_ANIMATION_SCENES=1   # Sequential — safe for free tier (25/month)
```

### `POLLING_INTERVAL_MS` (default: 3000)

How often to poll Mureka/Runway for job completion.

```env
MUREKA_POLLING_INTERVAL=2000    # More responsive, more API calls
RUNWAY_POLLING_INTERVAL=8000    # Runway jobs take longer, less polling needed
```

### `MAX_RETRY_ATTEMPTS` (default: 3)

```env
MAX_RETRY_ATTEMPTS=5            # More resilient, slower on failures
MAX_RETRY_ATTEMPTS=1            # Fast failure for debugging
```

---

## Bottleneck Analysis

### Stage 3 (Image Generation) — Optimizations

1. **Concurrency tuning**: Default 3 concurrent. Increase to 5 if you're on a paid Imagen plan with higher quotas.

2. **Image resolution**: Use `1024×1024` (square) for all formats — resize in FFmpeg at compile time. This avoids per-resolution pricing tiers.

3. **Caching**: If generating variations of the same scene, cache the base image and use Imagen inpainting for variations (saves 50%+ on images).

### Stage 4 (Animation) — Optimizations

1. **Skip if not needed**: Static mode generates a 4-second slideshow per scene with FFmpeg — free and instant.

2. **Batch submissions**: Submit all N scenes to Runway simultaneously, then poll all in parallel (already implemented in `runway-service.js`).

3. **Pika fallback**: Pika is generally faster (30–60s per clip vs 2–4 min for Runway) but lower quality.

4. **Clip duration**: Runway charges per second of output. Reducing from 5s to 4s clips saves 20% on animation costs.

### Stage 6 (Music) — Optimizations

1. **Mureka caching**: If generating multiple videos with the same mood/audience, reuse the music track (it's royalty-free).

2. **Pre-generate music library**: Create a library of 10–20 music tracks per audience/mood and randomly select instead of generating per-video.

### Stage 7 (FFmpeg Compilation) — Optimizations

1. **GPU acceleration**: If your server has an Nvidia GPU, FFmpeg can use NVENC/CUDA for faster encoding:
   ```env
   FFMPEG_HARDWARE_ACCEL=cuda
   ```

2. **Output bitrate**: For social media use cases, 4 Mbps is sufficient. The default 8 Mbps adds file size without perceptible quality gain.
   ```env
   FFMPEG_VIDEO_BITRATE=4M
   ```

3. **Two-pass encoding**: For archival quality, enable two-pass:
   ```env
   FFMPEG_TWO_PASS=true
   ```

---

## Memory Usage

| Component | Typical RAM | Peak RAM |
|-----------|-------------|---------|
| Node.js app | 150–300 MB | 500 MB |
| FFmpeg (per job) | 200–400 MB | 1 GB |
| PostgreSQL | 100–200 MB | 400 MB |
| Redis | 50–100 MB | 256 MB |
| **Total** | **500 MB–1 GB** | **~2 GB** |

> For concurrent workflows (multiple projects), plan 1 GB per simultaneous video compilation.

---

## Network Bandwidth

Each 60s video requires approximately:

| Transfer | Amount |
|---------|--------|
| API calls (text, polling) | ~1 MB |
| Image downloads (8 × 300KB) | ~2.4 MB |
| Animation downloads (8 × 15MB) | ~120 MB |
| Audio downloads (narration + music) | ~2 MB |
| **Total inbound** | **~125 MB** |
| Final video upload (if S3) | ~50 MB |

> Animation downloads dominate bandwidth. On metered connections, budget ~125 MB per animated 60s video.

---

## Monitoring Key Metrics

```bash
# Watch Node.js memory usage
watch -n 5 'docker stats videoforge-app --no-stream --format "{{.MemUsage}}"'

# Check active jobs in queue
redis-cli llen bull:videoforge:active

# Monitor FFmpeg CPU during compilation
docker stats videoforge-app

# Check disk usage of uploads
du -sh uploads/
du -sh uploads/video/    # Final videos are the largest
```

---

## Scaling Recommendations

| Volume | Setup |
|--------|-------|
| < 10 videos/day | Single instance, local storage, 4 GB RAM VPS |
| 10–50 videos/day | Single instance, S3 storage, 8 GB RAM VPS |
| 50–200 videos/day | 2 app instances, shared Redis+PostgreSQL, S3, load balancer |
| 200+ videos/day | Kubernetes, auto-scaling worker pool, CDN for asset delivery |

For worker pool scaling, extract `workflow-executor.js` into a separate worker process that reads from the Redis queue — the queue system already supports this pattern.
