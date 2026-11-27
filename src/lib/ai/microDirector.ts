import { getGenerativeModel, InferenceMode } from 'firebase/ai';
import {
  EASING_IDS,
  PALETTE_IDS,
  ScenePatchSchema,
  type EasingId,
  type PaletteId,
  type SceneGraph,
  type ScenePatch,
} from '../../types/scene';
import { detectNanoAvailability, getAiClient } from '../firebase';

const SCENE_PATCH_JSON_SCHEMA = {
  type: 'object',
  properties: {
    targetSceneIndex: { type: ['integer', 'null'], enum: [0, 1, 2, 3, null] },
    durationSec: { type: 'number' },
    palette: { type: 'string', enum: [...PALETTE_IDS] },
    easing: { type: 'string', enum: [...EASING_IDS] },
    kicker: { type: 'string' },
    headline: { type: 'string' },
    body: { type: 'string' },
    metricValue: { type: 'string' },
    metricLabel: { type: 'string' },
    ctaLabel: { type: 'string' },
  },
  required: ['targetSceneIndex'],
};

export function clampDuration(sec: number): number {
  return Math.min(8.0, Math.max(1.5, Number(sec.toFixed(2))));
}

export function parseRulePatch(instruction: string, graph: SceneGraph): ScenePatch {
  const lower = instruction.toLowerCase();
  const sceneMatch = instruction.match(/scene\s*([1-4])/i);
  const targetSceneIndex = sceneMatch ? ((Number(sceneMatch[1]) - 1) as 0 | 1 | 2 | 3) : null;

  const patch: ScenePatch = { targetSceneIndex };

  // Palette detection
  if (lower.includes('emerald') || lower.includes('green')) patch.palette = 'emerald-dark';
  else if (lower.includes('amber') || lower.includes('solar') || lower.includes('gold'))
    patch.palette = 'solar-amber';
  else if (lower.includes('light') || lower.includes('white')) patch.palette = 'clean-light';
  else if (lower.includes('obsidian') || lower.includes('cyan') || lower.includes('blue'))
    patch.palette = 'obsidian-cyan';

  // Duration detection
  const idx = targetSceneIndex ?? 0;
  const curDur = graph.scenes[idx].durationSec;
  const explicitSec = instruction.match(/(\d+(?:\.\d+)?)\s*s(?:ec)?\b/i);
  if (explicitSec) {
    patch.durationSec = clampDuration(Number(explicitSec[1]));
  } else if (lower.includes('faster') || lower.includes('shorter') || lower.includes('quicker')) {
    patch.durationSec = clampDuration(curDur * 0.75);
  } else if (lower.includes('slower') || lower.includes('longer')) {
    patch.durationSec = clampDuration(curDur * 1.25);
  }

  // Easing detection
  if (lower.includes('bouncy') || lower.includes('pop') || lower.includes('punch')) {
    patch.easing = 'back.out(1.4)';
  } else if (lower.includes('snappy') || lower.includes('expo')) {
    patch.easing = 'expo.out';
  } else if (lower.includes('smooth')) {
    patch.easing = 'power3.inOut';
  } else if (lower.includes('crisp')) {
    patch.easing = 'power2.out';
  }

  // Headline rewrite
  const headlineMatch = instruction.match(/(?:headline|title)\s+to\s+["']?([^"']+)["']?/i);
  if (headlineMatch) {
    patch.headline = headlineMatch[1].trim().slice(0, 80);
  }

  return patch;
}

export function applyScenePatch(graph: SceneGraph, patch: ScenePatch): SceneGraph {
  const nextPalette: PaletteId = patch.palette ?? graph.palette;
  const targetIdx = patch.targetSceneIndex;

  const nextScenes = graph.scenes.map((scene, idx) => {
    const appliesToScene =
      targetIdx === idx ||
      (targetIdx === null &&
        (patch.durationSec !== undefined ||
          patch.easing !== undefined ||
          patch.headline !== undefined ||
          patch.kicker !== undefined ||
          patch.body !== undefined) &&
        idx === 0);

    if (!appliesToScene) return scene;

    const nextEasing: EasingId = patch.easing ?? scene.easing;
    return {
      ...scene,
      durationSec:
        patch.durationSec !== undefined ? clampDuration(patch.durationSec) : scene.durationSec,
      easing: nextEasing,
      kicker: patch.kicker !== undefined ? patch.kicker.slice(0, 32) : scene.kicker,
      headline: patch.headline !== undefined ? patch.headline.slice(0, 80) : scene.headline,
      body: patch.body !== undefined ? patch.body.slice(0, 140) : scene.body,
      metricValue:
        patch.metricValue !== undefined ? patch.metricValue.slice(0, 32) : scene.metricValue,
      metricLabel:
        patch.metricLabel !== undefined ? patch.metricLabel.slice(0, 48) : scene.metricLabel,
      ctaLabel: patch.ctaLabel !== undefined ? patch.ctaLabel.slice(0, 28) : scene.ctaLabel,
    };
  }) as SceneGraph['scenes'];

  return {
    ...graph,
    palette: nextPalette,
    scenes: nextScenes,
  };
}

export interface MicroEditResult {
  graph: SceneGraph;
  patch: ScenePatch;
  inferenceSource: 'ON_DEVICE' | 'LOCAL_RULE';
  latencyMs: number;
}

export async function runMicroEdit(
  instruction: string,
  graph: SceneGraph
): Promise<MicroEditResult> {
  const start = performance.now();
  const availability = await detectNanoAvailability();
  const ai = getAiClient();

  if (availability === 'available' && ai) {
    try {
      const model = getGenerativeModel(ai, {
        mode: InferenceMode.ONLY_ON_DEVICE,
        onDeviceParams: {
          createOptions: {
            expectedInputs: [{ type: 'text', languages: ['en'] }],
            expectedOutputs: [{ type: 'text', languages: ['en'] }],
          },
          promptOptions: {
            responseConstraint: SCENE_PATCH_JSON_SCHEMA,
          },
        },
      });

      const summary = graph.scenes.map((s, i) => ({
        index: i,
        template: s.template,
        headline: s.headline,
        durationSec: s.durationSec,
      }));
      const prompt = `Convert this edit instruction into a ScenePatch JSON.\nCurrent palette: ${graph.palette}\nScenes: ${JSON.stringify(summary)}\nInstruction: ${instruction}`;
      const res = await model.generateContent(prompt);
      const parsed = ScenePatchSchema.safeParse(JSON.parse(res.response.text()));
      if (parsed.success) {
        return {
          graph: applyScenePatch(graph, parsed.data),
          patch: parsed.data,
          inferenceSource: 'ON_DEVICE',
          latencyMs: Math.round(performance.now() - start),
        };
      }
    } catch {
      // Fall through to deterministic local rule parser
    }
  }

  const patch = parseRulePatch(instruction, graph);
  return {
    graph: applyScenePatch(graph, patch),
    patch,
    inferenceSource: 'LOCAL_RULE',
    latencyMs: Math.round(performance.now() - start),
  };
}
