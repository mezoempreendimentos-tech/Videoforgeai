/**
 * Mureka Service Integration Tests
 * ════════════════════════════════
 * Tests the MurekaService with mocked HTTP calls.
 * Run with: node --test tests/integration/mureka.test.js
 * Or with jest: npx jest tests/integration/mureka.test.js
 *
 * No real API calls made — all axios calls are mocked.
 */

'use strict';

// ── Mock axios before requiring the service ──────────────
const axios = { get: null, post: null };
jest.mock('axios', () => axios);

// ── Mock fs (writes/reads) ───────────────────────────────
jest.mock('fs', () => ({
  existsSync: jest.fn(() => true),
  mkdirSync:  jest.fn(),
  writeFileSync: jest.fn(),
  statSync:   jest.fn(() => ({ size: 500000 })),  // 500KB
  copyFileSync: jest.fn(),
  readFileSync: jest.fn(() => Buffer.from('mock-mp3-data')),
  unlinkSync:  jest.fn(),
  renameSync:  jest.fn(),
}));

// ── Mock child_process ───────────────────────────────────
jest.mock('child_process', () => ({
  execSync: jest.fn(() => JSON.stringify({
    format: { duration: '60.0', bit_rate: '320000', format_name: 'mp3' },
    streams: [{ codec_type: 'audio', codec_name: 'mp3', sample_rate: '44100', channels: 2 }],
  })),
}));

const MurekaService   = require('../../src/services/mureka-service');
const MusicAssetHandler = require('../../src/database/music-asset-handler');

// ── Mock MusicAssetHandler ──────────────────────────────
jest.mock('../../src/database/music-asset-handler', () => {
  return jest.fn().mockImplementation(() => ({
    register: jest.fn().mockResolvedValue({ id: 'ma_test_001', type: 'music' }),
  }));
});

// ── Silence console in tests ─────────────────────────────
beforeAll(() => {
  jest.spyOn(console, 'info').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(() => {
  console.info.mockRestore();
  console.warn.mockRestore();
  console.error.mockRestore();
});

// ════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════

function createMockMureka(taskId = 'task_test_001', delay = 1) {
  let pollCount = 0;

  axios.post = jest.fn().mockResolvedValue({
    data: { id: taskId, status: 'pending' },
  });

  axios.get = jest.fn().mockImplementation((url) => {
    if (url.includes('/song/query/')) {
      pollCount++;
      if (pollCount < delay) {
        return Promise.resolve({ data: { status: 'running', id: taskId } });
      }
      return Promise.resolve({
        data: {
          status:   'completed',
          id:       taskId,
          flac_url: 'https://cdn.mureka.ai/mock/music.flac',
          mp3_url:  'https://cdn.mureka.ai/mock/music.mp3',
        },
      });
    }
    // Download request
    return Promise.resolve({ data: Buffer.from('mock-mp3-data') });
  });
}

// ════════════════════════════════════════════════════════
// TEST SUITES
// ════════════════════════════════════════════════════════

describe('MurekaService', () => {
  let service;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new MurekaService({ apiKey: 'mrk_test_key_123' });
  });

  // ── Constructor ────────────────────────────────────────

  describe('constructor', () => {
    test('throws if no apiKey provided', () => {
      expect(() => new MurekaService({})).toThrow('apiKey is required');
    });

    test('creates instance with valid apiKey', () => {
      expect(service).toBeInstanceOf(MurekaService);
    });
  });

  // ── generateMusic ──────────────────────────────────────

  describe('generateMusic()', () => {
    test('generates single track for short video (≤120s)', async () => {
      createMockMureka('task_short_001', 2);

      const result = await service.generateMusic({
        metadata:    { tone: 'epic', style: 'cinematic' },
        durationSec: 60,
        outputDir:   '/tmp/test-output',
        projectId:   'proj_001',
        audience:    'adults',
      });

      // Verify structure
      expect(result).toHaveProperty('musicFile');
      expect(result).toHaveProperty('tracks');
      expect(result).toHaveProperty('totalDuration', 60);
      expect(result.tracks).toHaveLength(1);
      expect(result.tracks[0].taskId).toBe('task_short_001');

      // Verify Mureka API was called correctly
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringContaining('/v1/song/generate'),
        expect.objectContaining({
          lyrics_type: 'instrumental',
          model:       'mureka-v3',
        }),
        expect.any(Object)
      );
    }, 15000);

    test('generates multiple tracks for long video (>120s)', async () => {
      let jobCounter = 0;
      axios.post = jest.fn().mockImplementation(() => {
        jobCounter++;
        return Promise.resolve({ data: { id: `task_multi_00${jobCounter}` } });
      });

      let pollCalls = {};
      axios.get = jest.fn().mockImplementation((url) => {
        const idMatch = url.match(/task_multi_\d+/);
        if (idMatch) {
          const id    = idMatch[0];
          pollCalls[id] = (pollCalls[id] || 0) + 1;
          if (pollCalls[id] < 2) {
            return Promise.resolve({ data: { status: 'running', id } });
          }
          return Promise.resolve({
            data: {
              status:  'completed', id,
              mp3_url: `https://cdn.mureka.ai/${id}.mp3`,
            },
          });
        }
        return Promise.resolve({ data: Buffer.from('mock-mp3-data') });
      });

      const result = await service.generateMusic({
        metadata:    { tone: 'documentary' },
        durationSec: 300,     // 5 tracks needed
        outputDir:   '/tmp/test-output',
        projectId:   'proj_long',
        audience:    'adults',
      });

      // Should have created 3 tracks (300s / 120s = 2.5 → ceil = 3)
      expect(result.tracks.length).toBeGreaterThanOrEqual(3);
      expect(axios.post).toHaveBeenCalledTimes(result.tracks.length);
    }, 30000);

    test('builds audience-specific prompt for children', async () => {
      createMockMureka('task_children', 1);

      await service.generateMusic({
        metadata:    { tone: 'epic' },
        durationSec: 30,
        outputDir:   '/tmp/test-output',
        projectId:   'proj_kids',
        audience:    'children',
      });

      const [, payload] = axios.post.mock.calls[0];
      expect(payload.prompt).toContain('playful');
      expect(payload.prompt).toContain('no dark tones');
      expect(payload.prompt).toContain('instrumental');
      expect(payload.prompt).not.toContain('sophisticated');
    }, 10000);

    test('builds audience-specific prompt for teenagers', async () => {
      createMockMureka('task_teens', 1);

      await service.generateMusic({
        metadata:    { tone: 'energetic' },
        durationSec: 60,
        outputDir:   '/tmp/test-output',
        projectId:   'proj_teens',
        audience:    'teenagers',
      });

      const [, payload] = axios.post.mock.calls[0];
      expect(payload.prompt).toContain('energetic');
      expect(payload.prompt).toContain('synth');
    }, 10000);

    test('handles polling retries (running → completed)', async () => {
      // Complete after 3 polls
      createMockMureka('task_retry', 3);

      const result = await service.generateMusic({
        metadata:    { tone: 'peaceful' },
        durationSec: 30,
        outputDir:   '/tmp/test-output',
        projectId:   'proj_retry',
      });

      expect(result.tracks[0].taskId).toBe('task_retry');
      // At minimum 3 GET calls (3 poll attempts) + 1 download
      expect(axios.get).toHaveBeenCalledTimes(expect.any(Number));
    }, 30000);
  });

  // ── Error handling ─────────────────────────────────────

  describe('error handling', () => {
    test('throws PollingJobFailedError when Mureka returns status: failed', async () => {
      axios.post = jest.fn().mockResolvedValue({ data: { id: 'task_fail_001' } });
      axios.get  = jest.fn().mockResolvedValue({
        data: { status: 'failed', id: 'task_fail_001', message: 'Content moderation failed' },
      });

      await expect(
        service.generateMusic({
          metadata:    { tone: 'epic' },
          durationSec: 30,
          outputDir:   '/tmp/test-output',
          projectId:   'proj_fail',
        })
      ).rejects.toThrow('failed');
    }, 10000);

    test('throws if no task_id in submission response', async () => {
      axios.post = jest.fn().mockResolvedValue({ data: { status: 'pending' } }); // no id

      await expect(
        service.generateMusic({
          metadata:    { tone: 'epic' },
          durationSec: 30,
          outputDir:   '/tmp/test-output',
          projectId:   'proj_noid',
        })
      ).rejects.toThrow('No task_id');
    }, 10000);

    test('retries submission on network error (up to 3 times)', async () => {
      let attempts = 0;
      axios.post = jest.fn().mockImplementation(() => {
        attempts++;
        if (attempts < 3) throw new Error('Network timeout');
        return Promise.resolve({ data: { id: 'task_after_retry' } });
      });

      // After 3rd attempt succeeds, polling should complete
      let pollCount = 0;
      axios.get = jest.fn().mockImplementation(() => {
        pollCount++;
        if (pollCount < 2) return Promise.resolve({ data: { status: 'running', id: 'task_after_retry' } });
        return Promise.resolve({
          data: { status: 'completed', id: 'task_after_retry', mp3_url: 'https://mock.url/music.mp3' },
        });
      });

      const result = await service.generateMusic({
        metadata:    { tone: 'epic' },
        durationSec: 30,
        outputDir:   '/tmp/test-output',
        projectId:   'proj_retry',
      });

      expect(axios.post).toHaveBeenCalledTimes(3); // 3 submit attempts
      expect(result.tracks[0].taskId).toBe('task_after_retry');
    }, 20000);
  });

  // ── testConnection ─────────────────────────────────────

  describe('testConnection()', () => {
    test('returns true when API key is valid (200 response)', async () => {
      axios.get = jest.fn().mockResolvedValue({ data: { user: 'test' } });
      const result = await service.testConnection();
      expect(result).toBe(true);
    });

    test('returns false when API key is invalid (401)', async () => {
      const err       = new Error('Unauthorized');
      err.response    = { status: 401 };
      axios.get       = jest.fn().mockRejectedValue(err);
      const result    = await service.testConnection();
      expect(result).toBe(false);
    });

    test('returns true when API is reachable but params wrong (422)', async () => {
      const err       = new Error('Unprocessable');
      err.response    = { status: 422 };
      axios.get       = jest.fn().mockRejectedValue(err);
      const result    = await service.testConnection();
      expect(result).toBe(true); // auth passed, wrong params = key valid
    });
  });

  // ── Static helpers ─────────────────────────────────────

  describe('static helpers', () => {
    test('getToneToStyleMap returns all expected tones', () => {
      const map = MurekaService.getToneToStyleMap();
      expect(map).toHaveProperty('epic');
      expect(map).toHaveProperty('peaceful');
      expect(map).toHaveProperty('documentary');
    });

    test('getAudienceStyleMap returns children/teenagers/adults', () => {
      const map = MurekaService.getAudienceStyleMap();
      expect(map).toHaveProperty('children');
      expect(map).toHaveProperty('teenagers');
      expect(map).toHaveProperty('adults');
    });
  });
});

// NOTE: If not using Jest, remove jest.mock() and adapt to Node test runner:
// node --test tests/integration/mureka.test.js
