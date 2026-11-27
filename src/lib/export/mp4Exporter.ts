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
import {
  buildTimeline,
  createInitialRenderState,
  getTotalDuration,
} from '../render/timelineEngine';
import { synthesizeSceneAudio } from './audioSynth';

export const EXPORT_FPS = 30;

export interface ExportResult {
  blob: Blob;
  mimeType: string;
  ext: 'mp4' | 'webm';
}

export async function exportSceneGraphToVideo(params: {
  graph: SceneGraph;
  onProgress: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<ExportResult> {
  const { graph, onProgress, signal } = params;
  const { width, height } = ASPECT_DIMENSIONS[graph.aspectRatio];
  // Enforce even dimensions for H.264 VideoEncoder
  const evenW = width % 2 === 0 ? width : width - 1;
  const evenH = height % 2 === 0 ? height : height - 1;

  const canAvc = await canEncodeVideo('avc', {
    width: evenW,
    height: evenH,
    bitrate: QUALITY_HIGH,
  });

  let format: Mp4OutputFormat | WebMOutputFormat;
  let videoCodec: 'avc' | 'vp9';
  let audioCodec: 'aac' | 'opus';
  let mimeType: string;
  let ext: 'mp4' | 'webm';

  if (canAvc) {
    if (!(await canEncodeAudio('aac'))) {
      registerAacEncoder();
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
      bitrate: QUALITY_HIGH,
    });
    const canOpus = await canEncodeAudio('opus');
    if (!canVp9 || !canOpus) {
      throw new Error('Browser WebCodecs lacks both H.264/AAC and VP9/Opus encoders.');
    }
    format = new WebMOutputFormat();
    videoCodec = 'vp9';
    audioCodec = 'opus';
    mimeType = 'video/webm';
    ext = 'webm';
  }

  const canvas = document.createElement('canvas');
  canvas.width = evenW;
  canvas.height = evenH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context for export.');

  const totalDuration = getTotalDuration(graph);
  const totalFrames = Math.max(1, Math.ceil(totalDuration * EXPORT_FPS));
  const audioBuffer = await synthesizeSceneAudio(graph);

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

  const state = createInitialRenderState();
  const tl = buildTimeline(graph, state);

  await output.start();
  onProgress(2);

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        await output.cancel();
        throw new DOMException('Export cancelled', 'AbortError');
      }

      const t = i / EXPORT_FPS;
      tl.seek(t, false);
      renderSceneAtTime(ctx, graph, state, evenW, evenH);
      await videoSource.add(t, 1 / EXPORT_FPS);

      if (i % 5 === 0 || i === totalFrames - 1) {
        onProgress(Math.round(((i + 1) / totalFrames) * 92));
      }
    }

    videoSource.close();
    await audioSource.add(audioBuffer);
    audioSource.close();
    onProgress(97);

    await output.finalize();
    onProgress(100);

    if (!target.buffer) {
      throw new Error('Export finalized without output buffer.');
    }
    return {
      blob: new Blob([target.buffer], { type: mimeType }),
      mimeType,
      ext,
    };
  } finally {
    tl.kill();
  }
}
