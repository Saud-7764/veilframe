import { getGenerativeModel, InferenceMode, Schema } from 'firebase/ai';
import {
  EASING_IDS,
  PALETTE_IDS,
  SceneGraphSchema,
  TEMPLATE_IDS,
  type AspectRatio,
  type SceneGraph,
  type SceneNode,
  type SlideDraft,
  type SlideDrafts,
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
    chartData: Schema.array({ items: Schema.number(), minItems: 3, maxItems: 6 }),
    bullets: Schema.array({ items: Schema.string(), maxItems: 3 }),
    caption: Schema.string(),
    durationSec: Schema.number(),
    easing: Schema.enumString({ enum: [...EASING_IDS] }),
  },
  optionalProperties: ['metricValue', 'metricLabel', 'ctaLabel', 'chartData', 'bullets', 'caption'],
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
    const rawChart = Array.isArray(s.chartData)
      ? s.chartData
          .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
          .slice(0, 6)
          .map((n) => Math.max(0, Math.min(100, Math.round(n))))
      : undefined;
    const rawBullets = Array.isArray(s.bullets)
      ? s.bullets
          .map((b) => cleanStr(b, 56))
          .filter(Boolean)
          .slice(0, 3)
      : undefined;

    return {
      ...s,
      id: typeof s.id === 'string' && s.id ? s.id : `scene-${idx + 1}`,
      kicker: cleanStr(s.kicker, 32, `Slide ${idx + 1}`),
      headline: cleanStr(s.headline, 80, ''),
      body: cleanStr(s.body, 140, ''),
      metricValue: s.metricValue !== undefined ? cleanStr(s.metricValue, 32) : undefined,
      metricLabel: s.metricLabel !== undefined ? cleanStr(s.metricLabel, 48) : undefined,
      ctaLabel: s.ctaLabel !== undefined ? cleanStr(s.ctaLabel, 28) : undefined,
      chartData: rawChart && rawChart.length >= 3 ? rawChart : undefined,
      bullets: rawBullets && rawBullets.length > 0 ? rawBullets : undefined,
      caption: s.caption !== undefined ? cleanStr(s.caption, 160) : undefined,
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

function buildSceneFromSlideDraft(
  draft: SlideDraft,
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
  const durationSec = Number.isFinite(draft.durationSec)
    ? Math.min(8.0, Math.max(1.5, Number(draft.durationSec.toFixed(2))))
    : spec.durationSec;
  const kicker = `Slide ${index + 1}`;
  const cleanTitle = draft.title.replace(/\s+/g, ' ').trim();
  const cleanSub = draft.subtitle.replace(/\s+/g, ' ').trim();

  if (!cleanTitle && !cleanSub) {
    return {
      id: `scene-${index + 1}`,
      template: spec.template,
      kicker,
      headline: '',
      body: '',
      durationSec,
      easing: spec.easing,
    };
  }

  const node: SceneNode = {
    id: `scene-${index + 1}`,
    template: spec.template,
    kicker,
    headline: safeTokenSlice(cleanTitle, 80),
    body: safeTokenSlice(cleanSub, 140),
    durationSec,
    easing: spec.easing,
  };

  if (spec.template === 'metric') {
    const combined = `${cleanTitle} ${cleanSub}`.trim();
    const tokenInSlide = combined.match(/\{\{(?:REVENUE|METRIC)_\d+\}\}/)?.[0];
    const figureInSlide =
      tokenInSlide ??
      combined.match(
        /(?:[$€£¥]\s?\d+(?:[.,]\d+)?(?:\s?[KMBTkmbt])?|\b\d+(?:[.,]\d+)?%|\b\d{1,3}(?:,\d{3})+\+?)/
      )?.[0];
    if (figureInSlide) {
      node.metricValue = safeTokenSlice(figureInSlide, 32);
      node.chartData = [26, 42, 61, 79, 100];
      if (cleanTitle === figureInSlide) {
        node.headline = '';
      }
    }
  }

  if (spec.template === 'cta') {
    const combined = `${cleanTitle} ${cleanSub}`.trim();
    const contactInSlide = combined.match(/\{\{(?:URL|EMAIL)_\d+\}\}/)?.[0];
    if (contactInSlide) {
      const isUrl = metadata.some((m) => m.token === contactInSlide && m.category === 'URL');
      node.ctaLabel = isUrl ? 'Open Link' : safeTokenSlice(contactInSlide, 28);
    }
  }

  return node;
}

export function buildFallbackStoryboard(
  anonymizedText: string,
  metadata: TokenMetadata[],
  aspectRatio: AspectRatio,
  anonymizedSlides?: SlideDrafts
): SceneGraph {
  if (anonymizedSlides) {
    const firstNonEmpty =
      anonymizedSlides.find((s) => s.title.trim())?.title ??
      anonymizedSlides.find((s) => s.subtitle.trim())?.subtitle ??
      'VeilCut Briefing';
    return {
      version: 1,
      title: safeTokenSlice(firstNonEmpty, 80) || 'VeilCut Briefing',
      palette: 'obsidian-cyan',
      aspectRatio,
      scenes: [
        buildSceneFromSlideDraft(anonymizedSlides[0], 0, metadata),
        buildSceneFromSlideDraft(anonymizedSlides[1], 1, metadata),
        buildSceneFromSlideDraft(anonymizedSlides[2], 2, metadata),
        buildSceneFromSlideDraft(anonymizedSlides[3], 3, metadata),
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
      caption: safeTokenSlice(`${productTok}: ${leadSentence}`, 160),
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
      chartData: [24, 39, 58, 77, 100],
      body: `Momentum validated with ${clientTok}.`,
      caption: safeTokenSlice(`${metricTok} tracked in ${dateOrSecond} with ${clientTok}.`, 160),
      durationSec: 3.5,
      easing: 'power3.inOut',
    },
    {
      id: 'scene-3',
      template: 'card',
      kicker: 'STRATEGIC ROLLOUT',
      headline: `Adoption Across ${clientTok}`,
      body: detailSentence,
      bullets: [
        safeTokenSlice(`Lead asset: ${productTok}`, 56),
        safeTokenSlice(`Key metric: ${metricTok}`, 56),
        safeTokenSlice(`Rollout window: ${dateOrSecond}`, 56),
      ].filter(Boolean),
      caption: safeTokenSlice(detailSentence, 160),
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
      caption: safeTokenSlice(`Connect with ${productTok} via ${contactTok}.`, 160),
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
  anonymizedSlides?: SlideDrafts;
  metadata: TokenMetadata[];
  aspectRatio: AspectRatio;
  offlineMode: boolean;
}): Promise<ChoreographResult> {
  const { anonymizedText, anonymizedSlides, metadata, aspectRatio, offlineMode } = params;
  const start = performance.now();
  const tokenSig = metadata.map((m) => m.token).join(',');
  const slideSig = anonymizedSlides
    ? anonymizedSlides.map((s) => `${s.title}\u0000${s.subtitle}\u0000${s.durationSec}`).join('||')
    : '';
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
          '- Map Slide 1..4 strictly to scenes[0]..scenes[3] in order: put Slide title into headline, Slide subtitle into body, and keep each slide durationSec verbatim.',
          '- Use ONLY wording and {{...}} tokens from that slide; NEVER invent extra company names, metrics, or filler text; leave empty fields as "".',
          '- For scenes[1] (metric), provide metricValue and a 5-point rising chartData array [0..100] ONLY when Slide 2 includes a number/metric token.',
          `Slide 1 (hook, ${anonymizedSlides[0].durationSec}s): title="${anonymizedSlides[0].title || ''}" | subtitle="${anonymizedSlides[0].subtitle || ''}"`,
          `Slide 2 (metric, ${anonymizedSlides[1].durationSec}s): title="${anonymizedSlides[1].title || ''}" | subtitle="${anonymizedSlides[1].subtitle || ''}"`,
          `Slide 3 (card, ${anonymizedSlides[2].durationSec}s): title="${anonymizedSlides[2].title || ''}" | subtitle="${anonymizedSlides[2].subtitle || ''}"`,
          `Slide 4 (cta, ${anonymizedSlides[3].durationSec}s): title="${anonymizedSlides[3].title || ''}" | subtitle="${anonymizedSlides[3].subtitle || ''}"`,
        ]
      : [
          '- Design dynamic motion-graphics scenes: include metricValue + metricLabel + a 5-number chartData trend (0..100) for scene 2 (metric), up to 3 crisp bullets for scene 3 (card), and a short spoken caption (<=140 chars) per scene.',
          `Anonymized brief: ${anonymizedText}`,
        ];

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

    const finalGraph: SceneGraph = anonymizedSlides
      ? {
          ...parsed.data,
          scenes: parsed.data.scenes.map((scene, idx) => ({
            ...scene,
            durationSec: Math.min(8.0, Math.max(1.5, anonymizedSlides[idx].durationSec)),
          })) as SceneGraph['scenes'],
        }
      : parsed.data;

    const source: 'IN_CLOUD' | 'ON_DEVICE' =
      result.response.inferenceSource === 'on_device' ? 'ON_DEVICE' : 'IN_CLOUD';
    storyboardCache.set(cacheKey, { graph: finalGraph, inferenceSource: source });

    return {
      graph: finalGraph,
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
