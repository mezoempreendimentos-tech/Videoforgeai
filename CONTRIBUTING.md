# Contributing to VideoForge AI

Thank you for your interest in contributing! This document explains how to get involved, what we need, and how to submit changes.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Ways to Contribute](#ways-to-contribute)
- [Development Setup](#development-setup)
- [Project Structure](#project-structure)
- [Coding Standards](#coding-standards)
- [Commit Conventions](#commit-conventions)
- [Pull Request Process](#pull-request-process)
- [Adding a New API Integration](#adding-a-new-api-integration)
- [Reporting Bugs](#reporting-bugs)
- [Feature Requests](#feature-requests)

---

## Code of Conduct

Be respectful, constructive, and inclusive. We don't tolerate harassment in any form. By participating, you agree to maintain a welcoming environment for everyone.

---

## Ways to Contribute

| Type | Examples |
|------|---------|
| 🐛 Bug fixes | Fix a broken API integration, resolve a UI glitch |
| ✨ New features | Add a new API provider, new video format support |
| 📚 Documentation | Improve README, add examples, fix typos |
| 🧪 Tests | Add integration tests, improve mock coverage |
| 🎨 Design | Improve UI/UX, accessibility, responsiveness |
| 🔧 DevOps | Improve Docker setup, CI/CD pipelines |

---

## Development Setup

### Prerequisites

- Node.js 18+
- FFmpeg
- Git

### Fork and clone

```bash
# 1. Fork the repo on GitHub (click the Fork button)

# 2. Clone your fork
git clone https://github.com/YOUR_USERNAME/videoforge-ai.git
cd videoforge-ai

# 3. Add the upstream remote
git remote add upstream https://github.com/original-owner/videoforge-ai.git

# 4. Install dependencies
npm install

# 5. Copy environment template
cp .env.example .env
# Add at least GOOGLE_API_KEY to .env for tests to pass
```

### Running in development mode

```bash
npm run dev
# Server restarts automatically on file changes (nodemon)
```

### Running tests

```bash
# All tests (with mocks, no real API calls needed)
npm test

# Integration tests only
npm run test:integration

# Test a real API connection (requires key in .env)
npm run test:apis
```

---

## Project Structure

Before contributing, understand the key directories:

```
src/
├── services/          # Business logic — modify with care
├── integrations/      # API adapters — add new APIs here
├── routes/            # Express handlers — keep thin
├── middleware/        # Auth, error handling, logging
├── utils/             # Shared utilities
└── database/          # Asset handlers and DB operations

public/                # Frontend — vanilla JS only, no frameworks
tests/
└── integration/       # Jest tests with nock mocks — add tests for any new integration
```

---

## Coding Standards

### JavaScript Style

- **ES2020+ features** are welcome (async/await, optional chaining, nullish coalescing)
- **No TypeScript** — this project uses plain JavaScript with JSDoc annotations for documentation
- **No frontend frameworks** — the frontend uses vanilla JS only
- **Consistent error handling** — always use try/catch in async functions; never swallow errors silently

### Naming Conventions

```javascript
// Files: kebab-case
google-service.js
runway-video.js

// Classes: PascalCase
class AssetStorageService { }

// Functions/variables: camelCase
async function generateMusic(prompt, duration) { }
const apiEndpoints = { };

// Constants: UPPER_SNAKE_CASE
const MAX_RETRY_ATTEMPTS = 3;
const DEFAULT_POLLING_INTERVAL_MS = 3000;
```

### Documentation

Every public function should have a JSDoc comment:

```javascript
/**
 * Generates instrumental music using the Mureka API.
 * @param {string} prompt - Music description including mood and style.
 * @param {number} duration - Target duration in seconds.
 * @param {string} audience - 'children' | 'teenagers' | 'adults'
 * @returns {Promise<{taskId: string, audioUrl: string, localPath: string}>}
 * @throws {ApiError} If Mureka API returns a non-200 status.
 */
async function generateMusic(prompt, duration, audience) { }
```

### Error Handling

```javascript
// ✅ Correct — classify and propagate
try {
  const result = await apiCall();
  return result;
} catch (error) {
  const classified = classifyApiError(error, 'mureka');
  logger.error('Mureka generation failed', { error: classified, taskId });
  throw classified;
}

// ❌ Incorrect — swallowing errors
try {
  const result = await apiCall();
  return result;
} catch (error) {
  console.log('error:', error);  // silent failure
  return null;
}
```

---

## Commit Conventions

We use [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short description>

[optional body]

[optional footer]
```

### Types

| Type | When to use |
|------|-------------|
| `feat` | New feature or API integration |
| `fix` | Bug fix |
| `docs` | Documentation only changes |
| `style` | Formatting, missing semicolons, etc |
| `refactor` | Code change that is not a fix or feature |
| `test` | Adding or modifying tests |
| `chore` | Build process, dependency updates, tooling |

### Examples

```bash
git commit -m "feat(integrations): add Kling AI as animation fallback"
git commit -m "fix(mureka): handle 429 rate limit with exponential backoff"
git commit -m "docs(readme): update quick start with Docker instructions"
git commit -m "test(runway): add fallback chain mock test for quota exceeded"
```

---

## Pull Request Process

1. **Create a branch** from `main`:
   ```bash
   git checkout -b feat/add-kling-animation
   ```

2. **Make your changes** following coding standards above.

3. **Add or update tests** for any changed functionality.

4. **Run the full test suite**:
   ```bash
   npm test
   ```

5. **Update documentation** if you've changed behavior or added new configuration options.

6. **Update `CHANGELOG.md`** — add an entry under `[Unreleased]`.

7. **Push and open a PR**:
   ```bash
   git push origin feat/add-kling-animation
   # Then open a PR on GitHub
   ```

8. **PR description** should include:
   - What does this PR do?
   - Why is this change needed?
   - How was it tested?
   - Any breaking changes?
   - Screenshots (for UI changes)

9. **Wait for review** — a maintainer will review within 3 business days.

---

## Adding a New API Integration

This is the most common type of contribution. Follow these steps:

### Step 1: Create the adapter file

Create `src/integrations/your-api-name.js`:

```javascript
/**
 * YourAPI Integration
 * =====================
 * Task type: 'image' | 'tts' | 'video-animation' | 'music' | 'text'
 * Docs: https://docs.yourapi.com
 */

const axios = require('axios');
const { API_ENDPOINTS } = require('../constants/api-endpoints');

const BASE_URL = 'https://api.yourapi.com/v1';

/**
 * Test API connectivity.
 * @param {string} apiKey
 * @returns {Promise<{ok: boolean, latency: number, model?: string}>}
 */
async function testConnection(apiKey) {
  const start = Date.now();
  try {
    const response = await axios.get(`${BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: 5000,
    });
    return { ok: true, latency: Date.now() - start };
  } catch (error) {
    return { ok: false, latency: Date.now() - start, error: error.message };
  }
}

// ... main function

module.exports = { testConnection, /* main function */ };
```

### Step 2: Register in api-endpoints.js

Add the API to `src/constants/api-endpoints.js`:

```javascript
'your-api': {
  baseUrl: 'https://api.yourapi.com/v1',
  capabilities: ['image'],  // task types this API supports
  defaultHeaders: { 'Content-Type': 'application/json' },
  timeout: 30000,
  rpmLimit: 50,
  rpdLimit: 500,
  costPerCall: 0.02,
}
```

### Step 3: Register in api-mapping.js

Add to the priority list for the appropriate task in `src/api-mapping.js`:

```javascript
'step3-images': {
  allowed: ['image'],
  priority: ['google-imagen', 'openai-dalle', 'stability-ai', 'your-api'],  // add here
}
```

### Step 4: Register in the frontend catalogue

Add to `public/api-selector.js` (the `API_CATALOGUE` object):

```javascript
'your-api': {
  id: 'your-api',
  name: 'YourAPI',
  provider: 'YourCompany',
  type: ['image'],
  speed: 4,         // 1-5
  cost: '$$',       // $, $$, $$$, $$$$
  costPerCall: 0.02,
  reliability: 98.5,
  freeQuota: '100 images/day',
  description: 'One-line description of what makes this API special.',
  docsUrl: 'https://docs.yourapi.com',
}
```

### Step 5: Add a test

Create or update `tests/integration/your-api.test.js` following the pattern in `mureka.test.js`.

### Step 6: Update documentation

- Add the API to the table in `README.md`
- Add setup instructions to `SETUP_APIS.md`
- Add cost data to `docs/COST_ESTIMATION.md`

---

## Reporting Bugs

Use the [Bug Report template](https://github.com/your-username/videoforge-ai/issues/new?template=bug_report.md).

Please include:
- VideoForge AI version (`package.json` → version)
- Node.js version (`node --version`)
- OS and version
- Exact error message from the terminal
- Steps to reproduce
- Expected vs actual behavior

---

## Feature Requests

Use the [Feature Request template](https://github.com/your-username/videoforge-ai/issues/new?template=feature_request.md).

Before opening a request, check:
- The [ROADMAP.md](ROADMAP.md) — it may already be planned
- Open issues — it may already be requested

---

Thank you for contributing to VideoForge AI! 🎬
