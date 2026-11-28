import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { ASPECT_DIMENSIONS, type SceneGraph } from '../../types/scene';
import { renderSceneAtTime } from '../render/canvasRenderer';
import { evaluateRenderState, getTotalDuration } from '../render/timelineEngine';
import { synthesizeSceneAudio } from './audioSynth';

export const EXPORT_FPS = 30;
let aacRegistered = false;

export interface ExportResult {
  blob: Blob;
  mimeType: string;
  ext: 'mp4' | 'webm';
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function checkAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }
}

type ExportStage =
  | 'probing'
  | 'synthesizing'
  | 'encoding'
  | 'muxing'
  | 'finalizing'
  | 'done'
  | 'cancelled';

export async function exportSceneGraphToVideo(params: {
  graph: SceneGraph;
  onProgress: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<ExportResult> {
  const { graph, onProgress, signal } = params;
  let stage: ExportStage = 'probing';
  checkAborted(signal);

  const { width, height } = ASPECT_DIMENSIONS[graph.aspectRatio];
  const evenW = width % 2 === 0 ? width : width - 1;
  const evenH = height % 2 === 0 ? height : height - 1;

  const canAvc = await canEncodeVideo('avc', {
    width: evenW,
    height: evenH,
    frameRate: EXPORT_FPS,
    quality: QUALITY_HIGH,
  });

  let format: Mp4OutputFormat | WebMOutputFormat;
  let videoCodec: 'avc' | 'vp9';
  let audioCodec: 'aac' | 'opus';
  let mimeType: string;
  let ext: 'mp4' | 'webm';

  if (canAvc) {
    const canAac = await canEncodeAudio('aac', {
      numberOfChannels: 2,
      sampleRate: 48000,
      quality: QUALITY_HIGH,
    });
    if (!canAac && !aacRegistered) {
      registerAacEncoder();
      aacRegistered = true;
    }
    format = new Mp4OutputFormat({ fastStart: 'in-memory' });
    videoCodec = 'avc';
    audioCodec = 'aac';
    mimeType = 'video/mp4';
    ext = 'mp4';
  } else {
    const canVp9 = await canEncodeVideo('vp9', {
      width: evenW,
      height: evenH,
      frameRate: EXPORT_FPS,
      quality: QUALITY_HIGH,
    });
    const canOpus = await canEncodeAudio('opus', {
      numberOfChannels: 2,
      sampleRate: 48000,
      quality: QUALITY_HIGH,
    });
    if (!canVp9 || !canOpus) {
      throw new Error('Browser WebCodecs lacks both H.264/AAC and VP9/Opus encoders.');
    }
    format = new WebMOutputFormat();
    videoCodec = 'vp9';
    audioCodec = 'opus';
    mimeType = 'video/webm';
    ext = 'webm';
  }

  checkAborted(signal);
  stage = 'synthesizing';
  const audioBuffer = await synthesizeSceneAudio(graph);
  checkAborted(signal);

  const canvas = document.createElement('canvas');
  canvas.width = evenW;
  canvas.height = evenH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context for export.');

  const totalDuration = getTotalDuration(graph);
  const totalFrames = Math.max(1, Math.ceil(totalDuration * EXPORT_FPS));

  const target = new BufferTarget();
  const output = new Output({ format, target });
  const videoSource = new CanvasSource(canvas, {
    codec: videoCodec,
    bitrate: QUALITY_HIGH,
  });
  const audioSource = new AudioBufferSource({
    codec: audioCodec,
    bitrate: QUALITY_HIGH,
  });

  output.addVideoTrack(videoSource, { frameRate: EXPORT_FPS });
  output.addAudioTrack(audioSource);

  await output.start();
  stage = 'encoding';
  onProgress(2);

  try {
    for (let i = 0; i < totalFrames; i++) {
      checkAborted(signal);

      const t = i / EXPORT_FPS;
      const state = evaluateRenderState(graph, t);
      renderSceneAtTime(ctx, graph, state, evenW, evenH);
      await videoSource.add(t, 1 / EXPORT_FPS);

      if (i % 2 === 0) {
        await yieldFrame();
      }
      if (i % 5 === 0 || i === totalFrames - 1) {
        onProgress(Math.round(((i + 1) / totalFrames) * 92));
      }
    }

    videoSource.close();
    checkAborted(signal);

    stage = 'muxing';
    await audioSource.add(audioBuffer);
    audioSource.close();
    onProgress(97);

    checkAborted(signal);
    stage = 'finalizing';
    await output.finalize();
    stage = 'done';
    onProgress(100);

    if (!target.buffer) {
      throw new Error(`Export finalized at stage=${stage} without output buffer.`);
    }
    return {
      blob: new Blob([target.buffer], { type: mimeType }),
      mimeType,
      ext,
    };
  } catch (err) {
    if (stage === 'encoding') {
      try { videoSource.close(); } catch { /* ignore on abort */ }
    }
    if (stage === 'muxing') {
      try { audioSource.close(); } catch { /* ignore on abort */ }
    }
    stage = 'cancelled';
    await output.cancel().catch(() => {});
    throw err;
  }
}
