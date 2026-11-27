import { getGenerativeModel, InferenceMode, Schema } from 'firebase/ai';
import {
  SceneGraphSchema,
  type AspectRatio,
  type SceneGraph,
  type SceneNode,
  type TokenMetadata,
} from '../../types/scene';
import { getAiClient, isCloudConfigured } from '../firebase';

const storyboardCache = new Map<string, SceneGraph>();

function fnv1aHex(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const sceneNodeFirebaseSchema = Schema.object({
  properties: {
    id: Schema.string(),
    template: Schema.enumString({ enum: ['hook', 'metric', 'card', 'cta'] }),
    kicker: Schema.string(),
    headline: Schema.string(),
    body: Schema.string(),
    metricValue: Schema.string(),
    metricLabel: Schema.string(),
    ctaLabel: Schema.string(),
    durationSec: Schema.number(),
    easing: Schema.enumString({
      enum: ['power2.out', 'power3.inOut', 'back.out(1.4)', 'expo.out'],
    }),
  },
  optionalProperties: ['metricValue', 'metricLabel', 'ctaLabel'],
});

const sceneGraphFirebaseSchema = Schema.object({
  properties: {
    version: Schema.number(),
    title: Schema.string(),
    palette: Schema.enumString({
      enum: ['obsidian-cyan', 'emerald-dark', 'solar-amber', 'clean-light'],
    }),
    aspectRatio: Schema.enumString({ enum: ['16:9', '9:16'] }),
    scenes: Schema.array({ items: sceneNodeFirebaseSchema }),
  },
});

export function validateCloudTokens(
  graph: SceneGraph,
  allowedMetadata: TokenMetadata[]
): SceneGraph {
  const allowed = new Set(allowedMetadata.map((m) => m.token));
  const stripUnknown = (text: string) =>
    text.replace(/\{\{[A-Z]+_\d+\}\}/g, (tok) => (allowed.has(tok) ? tok : ''));
  const stripOpt = (text?: string) => (text !== undefined ? stripUnknown(text) : undefined);

  return {
    ...graph,
    title: stripUnknown(graph.title),
    scenes: graph.scenes.map((s) => ({
      ...s,
      kicker: stripUnknown(s.kicker).slice(0, 32),
      headline: stripUnknown(s.headline).slice(0, 80),
      body: stripUnknown(s.body).slice(0, 140),
      metricValue: stripOpt(s.metricValue)?.slice(0, 32),
      metricLabel: stripOpt(s.metricLabel)?.slice(0, 48),
      ctaLabel: stripOpt(s.ctaLabel)?.slice(0, 28),
      durationSec: Math.min(8.0, Math.max(1.5, s.durationSec)),
    })) as SceneGraph['scenes'],
  };
}

function safeTokenSlice(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  let cut = clean.slice(0, maxLen);
  const lastOpen = cut.lastIndexOf('{{');
  const lastClose = cut.lastIndexOf('}}');
  if (lastOpen > lastClose) {
    cut = cut.slice(0, lastOpen).trimEnd();
  }
  return cut;
}

export function buildFallbackStoryboard(
  anonymizedText: string,
  metadata: TokenMetadata[],
  aspectRatio: AspectRatio
): SceneGraph {
  const findTok = (cats: TokenMetadata['category'][]) =>
    metadata.find((m) => cats.includes(m.category))?.token;
  const secondTok = (cats: TokenMetadata['category'][]) =>
    metadata.filter((m) => cats.includes(m.category))[1]?.token;

  const productTok = findTok(['PRODUCT', 'CLIENT']) ?? 'Launch Briefing';
  const metricTok = findTok(['REVENUE', 'METRIC']) ?? '100%';
  const dateOrSecond = secondTok(['METRIC', 'REVENUE']) ?? findTok(['DATE']) ?? '2026';
  const contactTok = findTok(['URL', 'EMAIL']) ?? 'Request Access';
  const summary =
    safeTokenSlice(anonymizedText, 120) ||
    'Confidential update compiled locally.';

  const scenes: [SceneNode, SceneNode, SceneNode, SceneNode] = [
    {
      id: 'scene-1',
      template: 'hook',
      kicker: 'EXECUTIVE BRIEF',
      headline: productTok,
      body: summary,
      durationSec: 3.0,
      easing: 'expo.out',
    },
    {
      id: 'scene-2',
      template: 'metric',
      kicker: 'KEY MILESTONE',
      headline: 'Verified Traction',
      metricValue: metricTok,
      metricLabel: 'Primary performance benchmark',
      body: `Milestone tracked for ${dateOrSecond}`,
      durationSec: 3.5,
      easing: 'power3.inOut',
    },
    {
      id: 'scene-3',
      template: 'card',
      kicker: 'MOMENTUM',
      headline: `Scaling ${productTok}`,
      body: summary,
      durationSec: 3.0,
      easing: 'power2.out',
    },
    {
      id: 'scene-4',
      template: 'cta',
      kicker: 'NEXT STEP',
      headline: `Connect with ${productTok}`,
      body: `Direct briefing channel: ${contactTok}`,
      ctaLabel: contactTok.slice(0, 28),
      durationSec: 2.5,
      easing: 'back.out(1.4)',
    },
  ];

  return {
    version: 1,
    title: `${productTok} Briefing`,
    palette: 'obsidian-cyan',
    aspectRatio,
    scenes,
  };
}

export interface ChoreographResult {
  graph: SceneGraph;
  inferenceSource: 'IN_CLOUD' | 'LOCAL_RULE';
  latencyMs: number;
  cached: boolean;
}

export async function choreographVideo(params: {
  anonymizedText: string;
  metadata: TokenMetadata[];
  aspectRatio: AspectRatio;
  offlineMode: boolean;
}): Promise<ChoreographResult> {
  const { anonymizedText, metadata, aspectRatio, offlineMode } = params;
  const start = performance.now();
  const cacheKey = fnv1aHex(`${anonymizedText}::${aspectRatio}`);

  const cached = storyboardCache.get(cacheKey);
  if (cached) {
    return {
      graph: cached,
      inferenceSource: 'LOCAL_RULE',
      latencyMs: Math.round(performance.now() - start),
      cached: true,
    };
  }

  const ai = getAiClient();
  if (offlineMode || !isCloudConfigured || !ai) {
    const fallback = buildFallbackStoryboard(anonymizedText, metadata, aspectRatio);
    return {
      graph: fallback,
      inferenceSource: 'LOCAL_RULE',
      latencyMs: Math.round(performance.now() - start),
      cached: false,
    };
  }

  try {
    const model = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: 'gemini-2.5-flash',
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: sceneGraphFirebaseSchema,
        },
      },
    });

    const prompt = [
      'Design a crisp 4-scene kinetic motion-graphics video JSON from this ANONYMIZED brief.',
      'STRICT RULES:',
      '- Preserve exact {{...}} placeholder tokens verbatim where appropriate; NEVER invent new {{...}} tokens.',
      `- Keep aspectRatio="${aspectRatio}", version=1, and exactly 4 scenes (hook, metric, card, cta).`,
      '- Keep kicker<=32 chars, headline<=80 chars, body<=140 chars, ctaLabel<=28 chars, durationSec between 1.5 and 8.0.',
      '',
      `Token metadata (non-sensitive): ${JSON.stringify(metadata)}`,
      `Anonymized brief: ${anonymizedText}`,
    ].join('\n');

    const result = await model.generateContent(prompt);
    const rawJson = JSON.parse(result.response.text());
    if (rawJson && typeof rawJson === 'object') {
      rawJson.version = 1;
      rawJson.aspectRatio = aspectRatio;
    }

    const parsed = SceneGraphSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new Error('Invalid SceneGraph schema from Cloud');
    }

    const validated = validateCloudTokens(parsed.data, metadata);
    storyboardCache.set(cacheKey, validated);

    const source =
      result.response.inferenceSource === 'on_device' ? 'LOCAL_RULE' : 'IN_CLOUD';

    return {
      graph: validated,
      inferenceSource: source,
      latencyMs: Math.round(performance.now() - start),
      cached: false,
    };
  } catch {
    const fallback = buildFallbackStoryboard(anonymizedText, metadata, aspectRatio);
    return {
      graph: fallback,
      inferenceSource: 'LOCAL_RULE',
      latencyMs: Math.round(performance.now() - start),
      cached: false,
    };
  }
}
