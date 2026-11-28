import { getGenerativeModel, InferenceMode, Schema } from 'firebase/ai';
import {
  EASING_IDS,
  PALETTE_IDS,
  SceneGraphSchema,
  TEMPLATE_IDS,
  type AspectRatio,
  type SceneGraph,
  type SceneNode,
  type TokenMetadata,
} from '../../types/scene';
import { getAiClient, isCloudConfigured } from '../firebase';

const storyboardCache = new Map<
  string,
  { graph: SceneGraph; inferenceSource: 'IN_CLOUD' | 'ON_DEVICE' | 'LOCAL_RULE' }
>();

function fnv1aHex(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function safeTokenSlice(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  let cut = clean.slice(0, maxLen);
  const lastOpen = cut.lastIndexOf('{{');
  const lastClose = cut.lastIndexOf('}}');
  if (lastOpen > lastClose) {
    cut = cut.slice(0, lastOpen).trimEnd();
  } else {
    const lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > maxLen * 0.5 && !cut.endsWith('}}')) {
      cut = cut.slice(0, lastSpace);
    }
  }
  return cut.replace(/[,\s]+$/g, '');
}

const sceneNodeFirebaseSchema = Schema.object({
  properties: {
    id: Schema.string(),
    template: Schema.enumString({ enum: [...TEMPLATE_IDS] }),
    kicker: Schema.string(),
    headline: Schema.string(),
    body: Schema.string(),
    metricValue: Schema.string(),
    metricLabel: Schema.string(),
    ctaLabel: Schema.string(),
    durationSec: Schema.number(),
    easing: Schema.enumString({ enum: [...EASING_IDS] }),
  },
  optionalProperties: ['metricValue', 'metricLabel', 'ctaLabel'],
});

const sceneGraphFirebaseSchema = Schema.object({
  properties: {
    version: Schema.number(),
    title: Schema.string(),
    palette: Schema.enumString({ enum: [...PALETTE_IDS] }),
    aspectRatio: Schema.enumString({ enum: ['16:9', '9:16'] }),
    scenes: Schema.array({ items: sceneNodeFirebaseSchema, minItems: 4, maxItems: 4 }),
  },
});

function normalizeRawGraph(
  raw: unknown,
  aspectRatio: AspectRatio,
  allowedMetadata: TokenMetadata[]
): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const obj = raw as Record<string, unknown>;
  const allowed = new Set(allowedMetadata.map((m) => m.token));
  const cleanStr = (val: unknown, max: number, fallback = '') => {
    const s = typeof val === 'string' ? val : fallback;
    const stripped = s.replace(/\{\{[A-Z]+_\d+\}\}/g, (tok) => (allowed.has(tok) ? tok : ''));
    return safeTokenSlice(stripped, max);
  };

  const rawScenes = Array.isArray(obj.scenes) ? obj.scenes.slice(0, 4) : [];
  const scenes = rawScenes.map((item, idx) => {
    const s = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const dur = typeof s.durationSec === 'number' && Number.isFinite(s.durationSec) ? s.durationSec : 3.0;
    return {
      ...s,
      id: typeof s.id === 'string' && s.id ? s.id : `scene-${idx + 1}`,
      kicker: cleanStr(s.kicker, 32, `Slide ${idx + 1}`),
      headline: cleanStr(s.headline, 80, ''),
      body: cleanStr(s.body, 140, ''),
      metricValue: s.metricValue !== undefined ? cleanStr(s.metricValue, 32) : undefined,
      metricLabel: s.metricLabel !== undefined ? cleanStr(s.metricLabel, 48) : undefined,
      ctaLabel: s.ctaLabel !== undefined ? cleanStr(s.ctaLabel, 28) : undefined,
      durationSec: Math.min(8.0, Math.max(1.5, dur)),
    };
  });

  return {
    ...obj,
    version: 1,
    title: cleanStr(obj.title, 80, 'VeilCut Briefing') || 'VeilCut Briefing',
    aspectRatio,
    scenes,
  };
}

export function validateCloudTokens(
  graph: SceneGraph,
  allowedMetadata: TokenMetadata[]
): SceneGraph {
  const normalized = normalizeRawGraph(graph, graph.aspectRatio, allowedMetadata);
  const parsed = SceneGraphSchema.safeParse(normalized);
  return parsed.success ? parsed.data : graph;
}

function buildSceneFromSlideText(
  slideText: string,
  index: 0 | 1 | 2 | 3,
  metadata: TokenMetadata[]
): SceneNode {
  const specs: Array<{
    template: SceneNode['template'];
    durationSec: number;
    easing: SceneNode['easing'];
  }> = [
    { template: 'hook', durationSec: 3.0, easing: 'expo.out' },
    { template: 'metric', durationSec: 3.5, easing: 'power3.inOut' },
    { template: 'card', durationSec: 3.0, easing: 'power2.out' },
    { template: 'cta', durationSec: 2.5, easing: 'back.out(1.4)' },
  ];
  const spec = specs[index];
  const kicker = `Slide ${index + 1}`;
  const rawLines = slideText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const clean = rawLines.join(' ');

  if (!clean) {
    return {
      id: `scene-${index + 1}`,
      template: spec.template,
      kicker,
      headline: '',
      body: '',
      durationSec: spec.durationSec,
      easing: spec.easing,
    };
  }

  let headline = '';
  let body = '';

  if (rawLines.length >= 2) {
    headline = safeTokenSlice(rawLines[0], 80);
    body = safeTokenSlice(rawLines.slice(1).join(' '), 140);
  } else if (clean.length <= 80) {
    headline = safeTokenSlice(clean, 80);
  } else {
    const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
    if (sentences.length >= 2 && sentences[0].length <= 80) {
      headline = safeTokenSlice(sentences[0], 80);
      body = safeTokenSlice(sentences.slice(1).join(' '), 140);
    } else {
      body = safeTokenSlice(clean, 140);
    }
  }

  const node: SceneNode = {
    id: `scene-${index + 1}`,
    template: spec.template,
    kicker,
    headline,
    body,
    durationSec: spec.durationSec,
    easing: spec.easing,
  };

  if (spec.template === 'metric') {
    const tokenInSlide = clean.match(/\{\{(?:REVENUE|METRIC)_\d+\}\}/)?.[0];
    const figureInSlide =
      tokenInSlide ?? clean.match(/(?:[$€£¥]\s?\d+(?:[.,]\d+)?(?:\s?[KMBTkmbt])?|\b\d+(?:[.,]\d+)?%|\b\d{1,3}(?:,\d{3})+\+?)/)?.[0];
    if (figureInSlide) {
      node.metricValue = safeTokenSlice(figureInSlide, 32);
      const remainder = clean.replace(figureInSlide, '').replace(/^[\s\-:·,]+|[\s\-:·,]+$/g, '').replace(/\s{2,}/g, ' ').trim();
      if (remainder && rawLines.length === 1) {
        node.headline = safeTokenSlice(remainder, 80);
        node.body = '';
      }
    }
  }

  if (spec.template === 'cta') {
    const contactInSlide = clean.match(/\{\{(?:URL|EMAIL)_\d+\}\}/)?.[0];
    if (contactInSlide) {
      const isUrl = metadata.some((m) => m.token === contactInSlide && m.category === 'URL');
      node.ctaLabel = isUrl ? 'Open Link' : safeTokenSlice(contactInSlide, 28);
    } else if (rawLines.length >= 2 && rawLines[rawLines.length - 1].length <= 28) {
      node.ctaLabel = safeTokenSlice(rawLines[rawLines.length - 1], 28);
      node.body = rawLines.length > 2 ? safeTokenSlice(rawLines.slice(1, -1).join(' '), 140) : '';
    }
  }

  return node;
}

export function buildFallbackStoryboard(
  anonymizedText: string,
  metadata: TokenMetadata[],
  aspectRatio: AspectRatio,
  anonymizedSlides?: [string, string, string, string]
): SceneGraph {
  if (anonymizedSlides) {
    const firstNonEmpty = anonymizedSlides.find((s) => s.trim()) ?? 'VeilCut Briefing';
    return {
      version: 1,
      title: safeTokenSlice(firstNonEmpty, 80) || 'VeilCut Briefing',
      palette: 'obsidian-cyan',
      aspectRatio,
      scenes: [
        buildSceneFromSlideText(anonymizedSlides[0], 0, metadata),
        buildSceneFromSlideText(anonymizedSlides[1], 1, metadata),
        buildSceneFromSlideText(anonymizedSlides[2], 2, metadata),
        buildSceneFromSlideText(anonymizedSlides[3], 3, metadata),
      ],
    };
  }

  const findTok = (cats: TokenMetadata['category'][]) =>
    metadata.find((m) => cats.includes(m.category))?.token;
  const secondTok = (cats: TokenMetadata['category'][]) =>
    metadata.filter((m) => cats.includes(m.category))[1]?.token;

  const productTok = findTok(['PRODUCT', 'CLIENT']) ?? 'Launch Briefing';
  const clientTok = findTok(['CLIENT']) ?? productTok;
  const metricTok = findTok(['REVENUE', 'METRIC']) ?? '100%';
  const dateOrSecond = secondTok(['METRIC', 'REVENUE']) ?? findTok(['DATE']) ?? '2026';
  const contactTok = findTok(['URL', 'EMAIL']) ?? 'Request Access';

  const sentences = anonymizedText
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
  const leadSentence =
    safeTokenSlice(sentences[0] ?? anonymizedText, 140) || 'Confidential update compiled locally.';
  const detailSentence =
    safeTokenSlice(sentences[1] ?? `Verified milestone across ${clientTok} and ${dateOrSecond}.`, 140) ||
    `Verified milestone across ${clientTok}.`;
  const isUrlContact = metadata.some((m) => m.token === contactTok && m.category === 'URL');

  const scenes: [SceneNode, SceneNode, SceneNode, SceneNode] = [
    {
      id: 'scene-1',
      template: 'hook',
      kicker: 'EXECUTIVE BRIEF',
      headline: productTok,
      body: leadSentence,
      durationSec: 3.0,
      easing: 'expo.out',
    },
    {
      id: 'scene-2',
      template: 'metric',
      kicker: 'KEY MILESTONE',
      headline: 'Verified Traction',
      metricValue: metricTok,
      metricLabel: `Tracked in ${dateOrSecond}`,
      body: `Momentum validated with ${clientTok}.`,
      durationSec: 3.5,
      easing: 'power3.inOut',
    },
    {
      id: 'scene-3',
      template: 'card',
      kicker: 'STRATEGIC ROLLOUT',
      headline: `Adoption Across ${clientTok}`,
      body: detailSentence,
      durationSec: 3.0,
      easing: 'power2.out',
    },
    {
      id: 'scene-4',
      template: 'cta',
      kicker: 'NEXT STEP',
      headline: `Connect with ${productTok}`,
      body: `Direct briefing channel: ${contactTok}`,
      ctaLabel: isUrlContact ? 'Open Briefing' : safeTokenSlice(contactTok, 28) || 'Request Access',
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
  inferenceSource: 'IN_CLOUD' | 'ON_DEVICE' | 'LOCAL_RULE';
  latencyMs: number;
  cached: boolean;
}

export async function choreographVideo(params: {
  anonymizedText: string;
  anonymizedSlides?: [string, string, string, string];
  metadata: TokenMetadata[];
  aspectRatio: AspectRatio;
  offlineMode: boolean;
}): Promise<ChoreographResult> {
  const { anonymizedText, anonymizedSlides, metadata, aspectRatio, offlineMode } = params;
  const start = performance.now();
  const tokenSig = metadata.map((m) => m.token).join(',');
  const slideSig = anonymizedSlides ? anonymizedSlides.join('||') : '';
  const cacheKey = fnv1aHex(`${anonymizedText}::${slideSig}::${tokenSig}::${aspectRatio}::${offlineMode}`);

  const cached = storyboardCache.get(cacheKey);
  if (cached) {
    return {
      graph: cached.graph,
      inferenceSource: cached.inferenceSource,
      latencyMs: Math.round(performance.now() - start),
      cached: true,
    };
  }

  const ai = getAiClient();
  if (offlineMode || !isCloudConfigured || !ai) {
    const fallback = buildFallbackStoryboard(anonymizedText, metadata, aspectRatio, anonymizedSlides);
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

    const slidePromptBlock = anonymizedSlides
      ? [
          '- Map Slide 1..4 strictly to scenes[0]..scenes[3] using ONLY the wording and {{...}} tokens provided for that slide.',
          '- NEVER invent extra company names, metrics, or filler text; leave headline or body empty ("") for any empty slide.',
          `Slide 1 (hook): ${anonymizedSlides[0] || '(empty)'}`,
          `Slide 2 (metric): ${anonymizedSlides[1] || '(empty)'}`,
          `Slide 3 (card): ${anonymizedSlides[2] || '(empty)'}`,
          `Slide 4 (cta): ${anonymizedSlides[3] || '(empty)'}`,
        ]
      : [`Anonymized brief: ${anonymizedText}`];

    const prompt = [
      'Design a crisp 4-scene kinetic motion-graphics video JSON from this ANONYMIZED brief.',
      'STRICT RULES:',
      '- Preserve exact {{...}} placeholder tokens verbatim where appropriate; NEVER invent new {{...}} tokens.',
      `- Keep aspectRatio="${aspectRatio}", version=1, and exactly 4 scenes (hook, metric, card, cta).`,
      '- Keep kicker<=32 chars, headline<=80 chars, body<=140 chars, ctaLabel<=28 chars, durationSec between 1.5 and 8.0.',
      '',
      `Token metadata (non-sensitive): ${JSON.stringify(metadata)}`,
      ...slidePromptBlock,
    ].join('\n');

    const result = await model.generateContent(prompt);
    const rawJson = JSON.parse(result.response.text());
    const normalized = normalizeRawGraph(rawJson, aspectRatio, metadata);

    const parsed = SceneGraphSchema.safeParse(normalized);
    if (!parsed.success) {
      throw new Error('Invalid SceneGraph schema from Cloud');
    }

    const source: 'IN_CLOUD' | 'ON_DEVICE' =
      result.response.inferenceSource === 'on_device' ? 'ON_DEVICE' : 'IN_CLOUD';
    storyboardCache.set(cacheKey, { graph: parsed.data, inferenceSource: source });

    return {
      graph: parsed.data,
      inferenceSource: source,
      latencyMs: Math.round(performance.now() - start),
      cached: false,
    };
  } catch {
    const fallback = buildFallbackStoryboard(anonymizedText, metadata, aspectRatio, anonymizedSlides);
    return {
      graph: fallback,
      inferenceSource: 'LOCAL_RULE',
      latencyMs: Math.round(performance.now() - start),
      cached: false,
    };
  }
}
