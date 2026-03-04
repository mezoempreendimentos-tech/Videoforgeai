/**
 * Animation Orchestrator Integration Tests
 * ═════════════════════════════════════════
 * Tests the AnimationOrchestrator with mocked RunwayService and PikaService.
 * Focuses on fallback logic, error classification, and chain ordering.
 *
 * Run with: npx jest tests/integration/runway-pika.test.js
 */

'use strict';

// ── Mock services ────────────────────────────────────────
const mockRunwayAnimateScenes = jest.fn();
const mockRunwayTestConnection = jest.fn();
jest.mock('../../src/services/runway-service', () => {
  return jest.fn().mockImplementation(() => ({
    animateScenes:   mockRunwayAnimateScenes,
    testConnection:  mockRunwayTestConnection,
    cancelTask:      jest.fn().mockResolvedValue(undefined),
  }));
});

const mockPikaAnimateScenes = jest.fn();
const mockPikaTestConnection = jest.fn();
jest.mock('../../src/services/pika-service', () => {
  return jest.fn().mockImplementation(() => ({
    animateScenes:   mockPikaAnimateScenes,
    testConnection:  mockPikaTestConnection,
  }));
});

// ── Mock video asset handler ──────────────────────────────
jest.mock('../../src/database/video-asset-handler', () =>
  jest.fn().mockImplementation(() => ({
    register: jest.fn().mockResolvedValue({ id: 'va_test_001' }),
  }))
);

const AnimationOrchestrator = require('../../src/integrations/animation-orchestrator');

// ── Silence logs ──────────────────────────────────────────
const mockLog = {
  info:  jest.fn(),
  warn:  jest.fn(),
  error: jest.fn(),
};

// ── Test data ─────────────────────────────────────────────
const TEST_IMAGES = [
  { sceneNumber: 1, file: '/tmp/scene_01.png' },
  { sceneNumber: 2, file: '/tmp/scene_02.png' },
];

const TEST_SCENES = [
  { sceneNumber: 1, description: 'Establishing shot of forest', cameraMovement: 'slow dolly-in' },
  { sceneNumber: 2, description: 'Close-up of glowing flower', cameraMovement: 'gentle push-in' },
];

const MOCK_RUNWAY_RESULT = {
  animations: [
    { sceneNumber: 1, file: '/tmp/animations/scene_1.mp4', provider: 'runway', fileSizeBytes: 1024000 },
    { sceneNumber: 2, file: '/tmp/animations/scene_2.mp4', provider: 'runway', fileSizeBytes: 980000 },
  ],
  totalScenes: 2,
  provider:    'runway',
  duration:    5,
};

const MOCK_PIKA_RESULT = {
  animations: [
    { sceneNumber: 1, file: '/tmp/animations/scene_1.mp4', provider: 'pika', fileSizeBytes: 800000 },
    { sceneNumber: 2, file: '/tmp/animations/scene_2.mp4', provider: 'pika', fileSizeBytes: 750000 },
  ],
  totalScenes: 2,
  provider:    'pika',
  duration:    5,
};

// ════════════════════════════════════════════════════════
// TESTS
// ════════════════════════════════════════════════════════

describe('AnimationOrchestrator', () => {
  let orchestrator;
  const BASE_OPTS = {
    images:     TEST_IMAGES,
    scenes:     TEST_SCENES,
    outputDir:  '/tmp/test-output',
    projectId:  'proj_test_001',
    format:     '16:9',
    secPerScene: 5,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    orchestrator = new AnimationOrchestrator({
      apiKeys: { runway: 'rk_test', pika: 'pk_test' },
      logger:  mockLog,
    });
  });

  // ── Success paths ──────────────────────────────────────

  describe('Runway success (primary)', () => {
    test('uses Runway when it succeeds on first attempt', async () => {
      mockRunwayAnimateScenes.mockResolvedValue(MOCK_RUNWAY_RESULT);

      const result = await orchestrator.animate(BASE_OPTS);

      expect(result.provider).toBe('runway');
      expect(result.fallback).toBe(false);
      expect(result.animations).toHaveLength(2);
      expect(mockRunwayAnimateScenes).toHaveBeenCalledTimes(1);
      expect(mockPikaAnimateScenes).not.toHaveBeenCalled();
    });

    test('passes correct format and secPerScene to Runway', async () => {
      mockRunwayAnimateScenes.mockResolvedValue(MOCK_RUNWAY_RESULT);

      await orchestrator.animate({ ...BASE_OPTS, format: '9:16', secPerScene: 10 });

      expect(mockRunwayAnimateScenes).toHaveBeenCalledWith(
        expect.objectContaining({ format: '9:16', secPerScene: 10 })
      );
    });

    test('records success in attemptLog', async () => {
      mockRunwayAnimateScenes.mockResolvedValue(MOCK_RUNWAY_RESULT);

      const result = await orchestrator.animate(BASE_OPTS);

      expect(result.attemptLog).toHaveLength(1);
      expect(result.attemptLog[0]).toMatchObject({
        provider:   'runway',
        status:     'success',
        sceneCount: 2,
      });
    });
  });

  // ── Fallback paths ─────────────────────────────────────

  describe('Runway fails → Pika fallback', () => {
    test('falls back to Pika when Runway throws', async () => {
      mockRunwayAnimateScenes.mockRejectedValue(new Error('Runway quota exceeded'));
      mockPikaAnimateScenes.mockResolvedValue(MOCK_PIKA_RESULT);

      const result = await orchestrator.animate(BASE_OPTS);

      expect(result.provider).toBe('pika');
      expect(result.fallback).toBe(true);
      expect(mockRunwayAnimateScenes).toHaveBeenCalledTimes(1);
      expect(mockPikaAnimateScenes).toHaveBeenCalledTimes(1);
    });

    test('classifies 402 error as quota_exceeded', async () => {
      const err = new Error('Payment required');
      err.response = { status: 402 };
      mockRunwayAnimateScenes.mockRejectedValue(err);
      mockPikaAnimateScenes.mockResolvedValue(MOCK_PIKA_RESULT);

      const result = await orchestrator.animate(BASE_OPTS);

      const runwayAttempt = result.attemptLog.find(a => a.provider === 'runway');
      expect(runwayAttempt.errorCode).toBe('quota_exceeded');
    });

    test('classifies 401 error as auth_failed', async () => {
      const err = new Error('Unauthorized');
      err.response = { status: 401 };
      mockRunwayAnimateScenes.mockRejectedValue(err);
      mockPikaAnimateScenes.mockResolvedValue(MOCK_PIKA_RESULT);

      const result = await orchestrator.animate(BASE_OPTS);

      const runwayAttempt = result.attemptLog.find(a => a.provider === 'runway');
      expect(runwayAttempt.errorCode).toBe('auth_failed');
    });

    test('records both attempts in attemptLog', async () => {
      mockRunwayAnimateScenes.mockRejectedValue(new Error('Runway failed'));
      mockPikaAnimateScenes.mockResolvedValue(MOCK_PIKA_RESULT);

      const result = await orchestrator.animate(BASE_OPTS);

      expect(result.attemptLog).toHaveLength(2);
      expect(result.attemptLog[0]).toMatchObject({ provider: 'runway', status: 'failed' });
      expect(result.attemptLog[1]).toMatchObject({ provider: 'pika', status: 'success' });
    });
  });

  // ── Full fallback chain ────────────────────────────────

  describe('Both fail → static fallback', () => {
    test('uses static images when both Runway and Pika fail', async () => {
      mockRunwayAnimateScenes.mockRejectedValue(new Error('Runway failed'));
      mockPikaAnimateScenes.mockRejectedValue(new Error('Pika failed'));

      const result = await orchestrator.animate(BASE_OPTS);

      expect(result.provider).toBe('static_images');
      expect(result.fallback).toBe(true);
      expect(result.animations).toHaveLength(2);
      expect(result.animations[0].isStatic).toBe(true);
    });

    test('static animations point to original image files', async () => {
      mockRunwayAnimateScenes.mockRejectedValue(new Error('fail'));
      mockPikaAnimateScenes.mockRejectedValue(new Error('fail'));

      const result = await orchestrator.animate(BASE_OPTS);

      expect(result.animations[0].file).toBe('/tmp/scene_01.png');
      expect(result.animations[1].file).toBe('/tmp/scene_02.png');
    });

    test('records 3 attempts in attemptLog (runway, pika, static)', async () => {
      mockRunwayAnimateScenes.mockRejectedValue(new Error('fail'));
      mockPikaAnimateScenes.mockRejectedValue(new Error('fail'));

      const result = await orchestrator.animate(BASE_OPTS);

      expect(result.attemptLog).toHaveLength(3);
      expect(result.attemptLog[2]).toMatchObject({
        provider: 'static_images',
        status:   'skipped',
      });
    });
  });

  // ── Force provider ─────────────────────────────────────

  describe('forceProvider override', () => {
    test('skips Runway and goes directly to Pika when forceProvider=pika', async () => {
      mockPikaAnimateScenes.mockResolvedValue(MOCK_PIKA_RESULT);

      const result = await orchestrator.animate({
        ...BASE_OPTS,
        forceProvider: 'pika',
      });

      expect(result.provider).toBe('pika');
      expect(mockRunwayAnimateScenes).not.toHaveBeenCalled();
      expect(mockPikaAnimateScenes).toHaveBeenCalledTimes(1);
    });

    test('uses static directly when forceProvider=static_images', async () => {
      const result = await orchestrator.animate({
        ...BASE_OPTS,
        forceProvider: 'static_images',
      });

      expect(result.provider).toBe('static_images');
      expect(mockRunwayAnimateScenes).not.toHaveBeenCalled();
      expect(mockPikaAnimateScenes).not.toHaveBeenCalled();
    });
  });

  // ── Unconfigured providers ─────────────────────────────

  describe('missing API keys', () => {
    test('skips Runway if no runway key configured', async () => {
      const orch = new AnimationOrchestrator({
        apiKeys: { runway: null, pika: 'pk_test' },
        logger:  mockLog,
      });

      mockPikaAnimateScenes.mockResolvedValue(MOCK_PIKA_RESULT);

      const result = await orch.animate(BASE_OPTS);

      expect(result.provider).toBe('pika');
      expect(mockRunwayAnimateScenes).not.toHaveBeenCalled();

      const runwayAttempt = result.attemptLog.find(a => a.provider === 'runway');
      expect(runwayAttempt?.reason).toContain('not configured');
    });

    test('uses static if no animation keys configured', async () => {
      const orch = new AnimationOrchestrator({
        apiKeys: { runway: null, pika: null },
        logger:  mockLog,
      });

      const result = await orch.animate(BASE_OPTS);

      expect(result.provider).toBe('static_images');
      expect(mockRunwayAnimateScenes).not.toHaveBeenCalled();
      expect(mockPikaAnimateScenes).not.toHaveBeenCalled();
    });
  });

  // ── Cancellation ──────────────────────────────────────

  describe('cancellation via AbortSignal', () => {
    test('stops chain when signal is aborted during Runway run', async () => {
      const controller = new AbortController();

      mockRunwayAnimateScenes.mockImplementation(async () => {
        controller.abort();
        const err  = new Error('Polling cancelled');
        err.code   = 'POLL_CANCELLED';
        throw err;
      });

      await expect(
        orchestrator.animate({ ...BASE_OPTS, signal: controller.signal })
      ).rejects.toThrow('POLL_CANCELLED');

      // Pika should NOT have been tried after cancellation
      expect(mockPikaAnimateScenes).not.toHaveBeenCalled();
    });
  });

  // ── onAttempt callback ─────────────────────────────────

  describe('onAttempt callback', () => {
    test('calls onAttempt with correct data on success', async () => {
      mockRunwayAnimateScenes.mockResolvedValue(MOCK_RUNWAY_RESULT);
      const onAttempt = jest.fn();

      await orchestrator.animate({ ...BASE_OPTS, onAttempt });

      expect(onAttempt).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'runway', status: 'starting' })
      );
    });

    test('calls onAttempt with failed status on error', async () => {
      mockRunwayAnimateScenes.mockRejectedValue(new Error('fail'));
      mockPikaAnimateScenes.mockResolvedValue(MOCK_PIKA_RESULT);
      const onAttempt = jest.fn();

      await orchestrator.animate({ ...BASE_OPTS, onAttempt });

      const calls = onAttempt.mock.calls.map(c => c[0]);
      expect(calls.some(c => c.provider === 'runway' && c.status === 'failed')).toBe(true);
    });
  });

  // ── testConnections ────────────────────────────────────

  describe('testConnections()', () => {
    test('returns status for both providers', async () => {
      mockRunwayTestConnection.mockResolvedValue({ ok: true, latencyMs: 120 });
      mockPikaTestConnection.mockResolvedValue({ ok: false, error: 'Not configured' });

      const results = await orchestrator.testConnections();

      expect(results.runway).toMatchObject({ ok: true, latencyMs: 120 });
      expect(results.pika).toMatchObject({ ok: false });
    });

    test('handles test connection errors gracefully', async () => {
      mockRunwayTestConnection.mockRejectedValue(new Error('Network error'));
      mockPikaTestConnection.mockResolvedValue({ ok: true });

      const results = await orchestrator.testConnections();

      expect(results.runway.ok).toBe(false);
      expect(results.pika.ok).toBe(true);
    });
  });
});
