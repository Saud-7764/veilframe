import { getGenerativeModel, InferenceMode } from 'firebase/ai';
import { z } from 'zod';
import {
  RedactNanoOutputSchema,
  VaultEntrySchema,
  type RedactionResult,
  type SceneGraph,
  type SecretCategory,
  type TokenMetadata,
  type VaultEntry,
} from '../../types/scene';
import { detectNanoAvailability, getAiClient } from '../firebase';

const VAULT_STORAGE_KEY = 'veilcut:vault:v1';

const REDACT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    entities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          value: { type: 'string' },
          category: { type: 'string', enum: ['PERSON', 'CLIENT', 'PRODUCT'] },
        },
        required: ['value', 'category'],
      },
    },
  },
  required: ['entities'],
};

interface SpanMatch {
  value: string;
  category: SecretCategory;
  source: 'REGEX' | 'ON_DEVICE';
}

const REGEX_RULES: Array<{ category: SecretCategory; regex: RegExp; group?: number }> = [
  { category: 'EMAIL', regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi },
  { category: 'URL', regex: /https?:\/\/[^\s)]+/gi },
  {
    category: 'REVENUE',
    regex:
      /(?:[$€£¥]\s?\d+(?:[.,]\d+)?(?:\s?[KMBTkmbt]|(?:,\d{3})+)?(?:\s?(?:ARR|MRR|GMV|revenue|valuation))?)/gi,
  },
  {
    category: 'METRIC',
    regex:
      /\b\d+(?:[.,]\d+)?%|\b\d{1,3}(?:,\d{3})+(?:\+)?(?:\s?(?:users|customers|clients|teams|seats|accounts|DAU|MAU))?/gi,
  },
  {
    category: 'DATE',
    regex:
      /\b(?:Q[1-4]\s?20\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})\b/gi,
  },
];

function collectRegexSpans(rawText: string): SpanMatch[] {
  const spans: SpanMatch[] = [];
  const seen = new Set<string>();

  const pushSpan = (val: string, category: SecretCategory) => {
    const trimmed = val.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    spans.push({ value: trimmed, category, source: 'REGEX' });
  };

  for (const rule of REGEX_RULES) {
    const matches = rawText.matchAll(rule.regex);
    for (const m of matches) {
      pushSpan(m[0], rule.category);
    }
  }

  // Product / Client named patterns
  for (const m of rawText.matchAll(/"([^"]{2,40})"/g)) {
    pushSpan(m[1], 'PRODUCT');
  }
  for (const m of rawText.matchAll(/\b(?:Project|Codename)\s+([A-Z][A-Za-z0-9_-]{1,24})\b/g)) {
    pushSpan(m[1], 'PRODUCT');
  }
  for (const m of rawText.matchAll(/\b([A-Z][A-Za-z0-9&-]{1,24}\s+(?:Corp|Inc|LLC|Ltd))\b/g)) {
    pushSpan(m[1], 'CLIENT');
  }

  return spans;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function rebuildRedactionFromEntries(
  rawText: string,
  entries: VaultEntry[],
  inferenceSource: 'ON_DEVICE' | 'LOCAL_RULE' = 'LOCAL_RULE',
  latencyMs = 0
): RedactionResult {
  let anonymizedText = rawText;
  const active = [...entries]
    .filter((e) => e.enabled)
    .sort((a, b) => b.originalValue.length - a.originalValue.length);

  for (const entry of active) {
    const re = new RegExp(escapeRegExp(entry.originalValue), 'g');
    anonymizedText = anonymizedText.replace(re, () => entry.token);
  }

  const metadata: TokenMetadata[] = active.map((e) => ({
    token: e.token,
    category: e.category,
    charLen: e.charLen,
  }));

  return {
    rawText,
    anonymizedText,
    entries,
    metadata,
    inferenceSource,
    latencyMs,
    rawSecretBytesUploaded: 0,
  };
}

export async function redactLocally(rawText: string): Promise<RedactionResult> {
  const start = performance.now();
  const spans = collectRegexSpans(rawText);
  let inferenceSource: 'ON_DEVICE' | 'LOCAL_RULE' = 'LOCAL_RULE';

  // Run ONLY_ON_DEVICE Nano on text if available; NEVER fall back to Cloud
  const availability = await detectNanoAvailability();
  if (availability === 'available') {
    const ai = getAiClient();
    if (ai) {
      try {
        const preMask = buildEntriesFromSpans(rawText, spans);
        const intermediate = rebuildRedactionFromEntries(rawText, preMask).anonymizedText;
        const model = getGenerativeModel(ai, {
          mode: InferenceMode.ONLY_ON_DEVICE,
          onDeviceParams: {
            createOptions: {
              expectedInputs: [{ type: 'text', languages: ['en'] }],
              expectedOutputs: [{ type: 'text', languages: ['en'] }],
            },
            promptOptions: {
              responseConstraint: REDACT_JSON_SCHEMA,
            },
          },
        });
        const prompt = `Extract any remaining unmasked sensitive PERSON, CLIENT, or PRODUCT names from this text. Ignore {{...}} tokens.\n\n${intermediate}`;
        const res = await model.generateContent(prompt);
        const parsed = RedactNanoOutputSchema.safeParse(JSON.parse(res.response.text()));
        if (parsed.success) {
          inferenceSource = 'ON_DEVICE';
          const existing = new Set(spans.map((s) => s.value));
          for (const ent of parsed.data.entities) {
            if (
              !ent.value.includes('{{') &&
              rawText.includes(ent.value) &&
              !existing.has(ent.value)
            ) {
              existing.add(ent.value);
              spans.push({ value: ent.value, category: ent.category, source: 'ON_DEVICE' });
            }
          }
        }
      } catch {
        // Strictly stay local on any Nano error
        inferenceSource = 'LOCAL_RULE';
      }
    }
  }

  const entries = buildEntriesFromSpans(rawText, spans);
  saveVaultEntries(entries);
  const latencyMs = Math.round(performance.now() - start);
  return rebuildRedactionFromEntries(rawText, entries, inferenceSource, latencyMs);
}

function buildEntriesFromSpans(rawText: string, spans: SpanMatch[]): VaultEntry[] {
  const counts: Partial<Record<SecretCategory, number>> = {};
  const entries: VaultEntry[] = [];
  const dedup = new Set<string>();

  for (const span of spans) {
    if (!rawText.includes(span.value) || dedup.has(span.value)) continue;
    dedup.add(span.value);
    const nextIdx = (counts[span.category] ?? 0) + 1;
    counts[span.category] = nextIdx;
    const token = `{{${span.category}_${nextIdx}}}`;
    entries.push({
      id: `${span.category}_${nextIdx}`,
      token,
      category: span.category,
      originalValue: span.value,
      charLen: span.value.length,
      enabled: true,
      source: span.source,
    });
  }
  return entries;
}

export function rehydrateText(text: string, entries: VaultEntry[]): string {
  const map = new Map<string, string>();
  for (const entry of entries) {
    if (entry.enabled) {
      map.set(entry.token, entry.originalValue);
    }
  }
  return text.replace(/\{\{[A-Z]+_\d+\}\}/g, (tok) => map.get(tok) ?? tok);
}

export function rehydrateSceneGraph(graph: SceneGraph, entries: VaultEntry[]): SceneGraph {
  const rehydrateOpt = (s?: string) => (s !== undefined ? rehydrateText(s, entries) : undefined);
  return {
    ...graph,
    title: rehydrateText(graph.title, entries),
    scenes: graph.scenes.map((scene) => ({
      ...scene,
      kicker: rehydrateText(scene.kicker, entries),
      headline: rehydrateText(scene.headline, entries),
      body: rehydrateText(scene.body, entries),
      metricValue: rehydrateOpt(scene.metricValue),
      metricLabel: rehydrateOpt(scene.metricLabel),
      ctaLabel: rehydrateOpt(scene.ctaLabel),
      caption: rehydrateOpt(scene.caption),
      bullets: scene.bullets?.map((b) => rehydrateText(b, entries)),
    })) as SceneGraph['scenes'],
  };
}

export function saveVaultEntries(entries: VaultEntry[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadVaultEntries(): VaultEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = z.array(VaultEntrySchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}
