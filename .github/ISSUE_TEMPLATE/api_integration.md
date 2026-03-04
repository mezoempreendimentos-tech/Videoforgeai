---
name: API Integration Request
about: Request support for a new AI API provider
title: '[API] Add support for '
labels: api-integration, enhancement
assignees: ''
---

## API Name

<!-- Full name of the API provider (e.g. "Kling AI", "Suno AI") -->

## API Website & Documentation

- Website: 
- API Docs: 
- Pricing: 

## Task Type

<!-- Which pipeline stage(s) would this API serve? -->

- [ ] Text / LLM (Stages 1, 2)
- [ ] Image Generation (Stage 3)
- [ ] Video Animation (Stage 4)
- [ ] Text-to-Speech / Narration (Stage 5)
- [ ] Music Generation (Stage 6)

## Why is this API valuable?

<!-- What makes this API better/different from existing options? Cost, quality, speed, unique features? -->

## Comparison with Existing Options

| Feature | New API | Current Primary | Current Fallback |
|---------|---------|----------------|-----------------|
| Cost per call | | | |
| Speed | | | |
| Quality | | | |
| Free tier | | | |
| Rate limits | | | |

## API Authentication

<!-- How does this API authenticate? -->

- [ ] API Key (Bearer token)
- [ ] API Key (custom header)
- [ ] OAuth 2.0
- [ ] Other: 

## Request/Response Pattern

<!-- Is this API synchronous or job-based (async polling)? -->

- [ ] Synchronous (immediate response)
- [ ] Job-based (create job → poll → download)
- [ ] WebSocket / streaming
- [ ] Other:

## Sample API Call

```bash
# Paste a sample cURL or API call here
curl -X POST https://api.example.com/v1/generate \
  -H "Authorization: Bearer YOUR_KEY" \
  -d '{"prompt": "example"}'
```

## Willingness to Implement

- [ ] I can implement this integration (see [CONTRIBUTING.md](../../CONTRIBUTING.md) → "Adding a New API Integration")
- [ ] I can provide API access for testing
- [ ] Just suggesting
