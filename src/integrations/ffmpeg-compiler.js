/**
 * VideoForge AI — FFmpeg Video Compiler Integration
 * ────────────────────────────────────────────────────
 * Handles: STEP 7 — Final video compilation
 *
 * Strategies:
 *   STATIC:  images → slideshow video → mix audio
 *   DYNAMIC: video clips → concat → mix audio
 *
 * Output files:
 *   video_final.mp4   — complete video with all audio
 *   narration.mp3     — isolated narration (copy from step 5)
 *   music.mp3         — isolated music (copy from step 6)
 */
'use strict';

const ffmpeg = require('fluent-ffmpeg');
const fs     = require('fs');
const path   = require('path');
const { execSync, exec } = require('child_process');
const { promisify }      = require('util');
const execAsync = promisify(exec);
const { TASK_TYPES } = require('../api-mapping');

class FFmpegCompiler {
  constructor({ apiKey, config = {} }) {
    // No API key needed — local tool
    this._config = config;
  }

  async execute(task, payload) {
    if (task !== TASK_TYPES.VIDEO_COMPILATION) throw new Error(`FFmpegCompiler: unsupported task "${task}"`);
    return this.compileVideo(payload);
  }

  /**
   * Compiles the final video from all assets.
   *
   * @param {object} p
   * @param {string}  p.outputDir       Base output directory
   * @param {Array}   p.scenes          Storyboard scenes
   * @param {Array}   p.images          [{sceneNumber, file}] — for static
   * @param {Array}   p.animations      [{sceneNumber, file}] — for dynamic
   * @param {string}  p.narrationFile   Path to narration.mp3 (optional)
   * @param {string}  p.musicFile       Path to music.mp3 (optional)
   * @param {string}  p.animationType   'static' | 'dynamic'
   * @param {string}  p.format          '16:9'|'9:16'|'1:1'|'4:3'
   * @param {number}  p.durationSec     Target total duration
   * @param {number}  [p.secPerScene]   Seconds per scene (default: 8)
   * @returns {Promise<{ videoFile, narrationFile, musicFile, duration }>}
   */
  async compileVideo({ outputDir, scenes, images, animations, narrationFile, musicFile, animationType, format, durationSec, secPerScene = 8 }) {
    const finalDir = path.join(outputDir, 'final');
    if (!fs.existsSync(finalDir)) fs.mkdirSync(finalDir, { recursive: true });

    const { width, height } = this._formatToDimensions(format);
    const rawVideoPath = path.join(finalDir, 'raw_video.mp4');
    const finalVideoPath = path.join(finalDir, 'video_final.mp4');

    // STEP 1: Create base video (slideshow or concat animations)
    if (animationType === 'dynamic' && animations?.length > 0) {
      await this._concatAnimations(animations, rawVideoPath, durationSec);
    } else {
      await this._createSlideshow(images, scenes, rawVideoPath, width, height, secPerScene);
    }

    // STEP 2: Mix audio tracks into final video
    const finalFile = await this._mixAudio({
      inputVideo:    rawVideoPath,
      narrationFile: narrationFile || null,
      musicFile:     musicFile || null,
      outputFile:    finalVideoPath,
      durationSec,
    });

    // STEP 3: Copy isolated audio files to final dir
    const finalNarration = path.join(finalDir, 'narration.mp3');
    const finalMusic     = path.join(finalDir, 'music.mp3');

    if (narrationFile && fs.existsSync(narrationFile)) fs.copyFileSync(narrationFile, finalNarration);
    if (musicFile     && fs.existsSync(musicFile))     fs.copyFileSync(musicFile, finalMusic);

    const duration = await this._getVideoDuration(finalFile);

    return {
      videoFile:     finalFile,
      narrationFile: fs.existsSync(finalNarration) ? finalNarration : null,
      musicFile:     fs.existsSync(finalMusic)     ? finalMusic     : null,
      duration,
      outputDir:     finalDir,
    };
  }

  // ── Slideshow (static mode) ────────────────────────────

  async _createSlideshow(images, scenes, outputPath, width, height, secPerScene) {
    // Build complex FFmpeg filter for per-scene durations
    const sortedImages = [...images].sort((a, b) => a.sceneNumber - b.sceneNumber);

    // Create concat demuxer file
    const listFile = outputPath + '.concat.txt';
    const lines = sortedImages.map(img => {
      const scene    = scenes.find(s => s.sceneNumber === img.sceneNumber);
      const duration = scene?.duration || secPerScene;
      return `file '${img.file}'\nduration ${duration}`;
    });
    // Repeat last image to avoid last-frame issue
    if (sortedImages.length > 0) {
      lines.push(`file '${sortedImages[sortedImages.length - 1].file}'`);
    }
    fs.writeFileSync(listFile, lines.join('\n'));

    try {
      await execAsync(
        `ffmpeg -y -f concat -safe 0 -i "${listFile}" ` +
        `-vf "scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p" ` +
        `-c:v libx264 -preset medium -crf 23 -r 30 "${outputPath}"`,
        { timeout: 300000 }
      );
    } finally {
      if (fs.existsSync(listFile)) fs.unlinkSync(listFile);
    }
  }

  // ── Animation concat (dynamic mode) ───────────────────

  async _concatAnimations(animations, outputPath, durationSec) {
    const sorted  = [...animations].sort((a, b) => a.sceneNumber - b.sceneNumber);
    const listFile = outputPath + '.list.txt';
    fs.writeFileSync(listFile, sorted.map(a => `file '${a.file}'`).join('\n'));
    try {
      await execAsync(
        `ffmpeg -y -f concat -safe 0 -i "${listFile}" ` +
        `-t ${durationSec} -c:v libx264 -preset medium -crf 23 -r 30 "${outputPath}"`,
        { timeout: 300000 }
      );
    } finally {
      if (fs.existsSync(listFile)) fs.unlinkSync(listFile);
    }
  }

  // ── Audio mixing ───────────────────────────────────────

  async _mixAudio({ inputVideo, narrationFile, musicFile, outputFile, durationSec }) {
    if (!narrationFile && !musicFile) {
      // No audio — just copy video
      fs.copyFileSync(inputVideo, outputFile);
      return outputFile;
    }

    let cmd = `ffmpeg -y -i "${inputVideo}"`;
    let filterComplex = '';
    let mapArgs = '-map 0:v';

    if (narrationFile && musicFile) {
      // Both: narration at full vol, music at 20%
      cmd += ` -i "${narrationFile}" -i "${musicFile}"`;
      filterComplex = `-filter_complex "[1:a]aformat=fltp:44100:stereo[narr];[2:a]volume=0.2[mus];[narr][mus]amix=inputs=2:duration=first[aout]" -map "[aout]"`;
    } else if (narrationFile) {
      cmd += ` -i "${narrationFile}"`;
      filterComplex = `-map 1:a`;
    } else if (musicFile) {
      cmd += ` -i "${musicFile}"`;
      filterComplex = `-map 1:a`;
    }

    cmd += ` ${mapArgs} ${filterComplex} -c:v copy -c:a aac -b:a 192k -t ${durationSec} "${outputFile}"`;

    await execAsync(cmd, { timeout: 300000 });
    return outputFile;
  }

  // ── Helpers ────────────────────────────────────────────

  async _getVideoDuration(filePath) {
    try {
      const { stdout } = await execAsync(
        `ffprobe -v quiet -show_entries format=duration -of csv=p=0 "${filePath}"`
      );
      return parseFloat(stdout.trim());
    } catch { return 0; }
  }

  _formatToDimensions(format) {
    const map = {
      '16:9': { width: 1920, height: 1080 },
      '9:16': { width: 1080, height: 1920 },
      '1:1':  { width: 1080, height: 1080 },
      '4:3':  { width: 1440, height: 1080 },
    };
    return map[format] || { width: 1920, height: 1080 };
  }

  /**
   * Validates that FFmpeg is available on the system.
   */
  static async checkFFmpegInstalled() {
    try {
      const { stdout } = await execAsync('ffmpeg -version');
      return { available: true, version: stdout.split('\n')[0] };
    } catch {
      return { available: false, version: null };
    }
  }
}

module.exports = FFmpegCompiler;

