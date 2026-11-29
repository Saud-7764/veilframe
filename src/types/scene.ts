import { z } from 'zod';

export const SECRET_CATEGORIES = [
  'PRODUCT',
  'REVENUE',
  'METRIC',
  'CLIENT',
  'PERSON',
  'EMAIL',
  'URL',
  'DATE',
] as const;

export type SecretCategory = (typeof SECRET_CATEGORIES)[number];

export const VaultEntrySchema = z.object({
  id: z.string().min(1),
  token: z.string().regex(/^\{\{[A-Z]+_\d+\}\}$/),
  category: z.enum(SECRET_CATEGORIES),
  originalValue: z.string().min(1),
  charLen: z.number().int().nonnegative(),
  enabled: z.boolean(),
  source: z.enum(['REGEX', 'ON_DEVICE']),
});

export type VaultEntry = z.infer<typeof VaultEntrySchema>;

export interface TokenMetadata {
  token: string;
  category: SecretCategory;
  charLen: number;
}

export interface RedactionResult {
  rawText: string;
  anonymizedText: string;
  entries: VaultEntry[];
  metadata: TokenMetadata[];
  inferenceSource: 'ON_DEVICE' | 'LOCAL_RULE';
  latencyMs: number;
  rawSecretBytesUploaded: 0;
}

export const RedactNanoOutputSchema = z.object({
  entities: z.array(
    z.object({
      value: z.string().min(2),
      category: z.enum(['PERSON', 'CLIENT', 'PRODUCT']),
    })
  ),
});

export type RedactNanoOutput = z.infer<typeof RedactNanoOutputSchema>;

export const TEMPLATE_IDS = ['hook', 'metric', 'card', 'cta'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const PALETTE_IDS = [
  'obsidian-cyan',
  'emerald-dark',
  'solar-amber',
  'clean-light',
] as const;
export type PaletteId = (typeof PALETTE_IDS)[number];

export const EASING_IDS = [
  'power2.out',
  'power3.inOut',
  'back.out(1.4)',
  'expo.out',
] as const;
export type EasingId = (typeof EASING_IDS)[number];

export const ASPECT_RATIOS = ['16:9', '9:16'] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 1080, height: 1920 },
};

export const SceneNodeSchema = z.object({
  id: z.string().min(1),
  template: z.enum(TEMPLATE_IDS),
  kicker: z.string().max(32),
  headline: z.string().max(80),
  body: z.string().max(140),
  metricValue: z.string().max(32).optional(),
  metricLabel: z.string().max(48).optional(),
  ctaLabel: z.string().max(28).optional(),
  chartData: z.array(z.number().min(0).max(100)).min(3).max(6).optional(),
  bullets: z.array(z.string().max(56)).max(3).optional(),
  caption: z.string().max(160).optional(),
  durationSec: z.number().min(1.5).max(8.0),
  easing: z.enum(EASING_IDS),
});

export type SceneNode = z.infer<typeof SceneNodeSchema>;

export const SceneGraphSchema = z.object({
  version: z.literal(1),
  title: z.string().min(1).max(80),
  palette: z.enum(PALETTE_IDS),
  aspectRatio: z.enum(ASPECT_RATIOS),
  captionsEnabled: z.boolean().optional(),
  scenes: z.tuple([SceneNodeSchema, SceneNodeSchema, SceneNodeSchema, SceneNodeSchema]),
});

export type SceneGraph = z.infer<typeof SceneGraphSchema>;

export const ScenePatchSchema = z.object({
  targetSceneIndex: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.null(),
  ]),
  durationSec: z.number().min(1.5).max(8.0).optional(),
  palette: z.enum(PALETTE_IDS).optional(),
  easing: z.enum(EASING_IDS).optional(),
  kicker: z.string().max(32).optional(),
  headline: z.string().max(80).optional(),
  body: z.string().max(140).optional(),
  metricValue: z.string().max(32).optional(),
  metricLabel: z.string().max(48).optional(),
  ctaLabel: z.string().max(28).optional(),
  chartData: z.array(z.number().min(0).max(100)).min(3).max(6).optional(),
  bullets: z.array(z.string().max(56)).max(3).optional(),
  caption: z.string().max(160).optional(),
});

export type ScenePatch = z.infer<typeof ScenePatchSchema>;

export type InputMode = 'brief' | 'slides';

export type PipelinePhase = 'idle' | 'redacting' | 'generating' | 'editing' | 'exporting';

export type TransportState = 'paused' | 'playing' | 'ended';

export interface SlideDraft {
  title: string;
  subtitle: string;
  durationSec: number;
}

export type SlideDrafts = [SlideDraft, SlideDraft, SlideDraft, SlideDraft];

export interface TelemetryEvent {
  id: string;
  step: 'redact' | 'choreograph' | 'micro-edit';
  inferenceSource: 'ON_DEVICE' | 'IN_CLOUD' | 'LOCAL_RULE';
  latencyMs: number;
  rawSecretBytesUploaded: 0;
  timestamp: number;
  detail: string;
}

export interface SceneRenderState {
  sceneIndex: number;
  globalTime: number;
  localProgress: number;
  opacity: number;
  translateY: number;
  translateX: number;
  scale: number;
  metricProgress: number;
  accentPulse: number;
  kickerProgress: number;
  headlineProgress: number;
  bodyProgress: number;
  ctaProgress: number;
  chartProgress: number;
}
