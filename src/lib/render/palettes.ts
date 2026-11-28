import type { PaletteId } from '../../types/scene';

export interface PaletteTokens {
  id: PaletteId;
  label: string;
  bg: string;
  surface: string;
  accent: string;
  textPrimary: string;
  textMuted: string;
  gridStroke: string;
}

export const PALETTES: Record<PaletteId, PaletteTokens> = {
  'obsidian-cyan': {
    id: 'obsidian-cyan',
    label: 'Graphite Teal',
    bg: '#141415',
    surface: '#1c1c1e',
    accent: '#2dd4bf',
    textPrimary: '#ededed',
    textMuted: '#a1a1a6',
    gridStroke: 'rgba(237, 237, 237, 0.09)',
  },
  'emerald-dark': {
    id: 'emerald-dark',
    label: 'Forest Ink',
    bg: '#111513',
    surface: '#181e1b',
    accent: '#4cc38a',
    textPrimary: '#edf2ef',
    textMuted: '#9aa8a0',
    gridStroke: 'rgba(237, 242, 239, 0.09)',
  },
  'solar-amber': {
    id: 'solar-amber',
    label: 'Warm Charcoal',
    bg: '#161412',
    surface: '#201d1a',
    accent: '#e5a93c',
    textPrimary: '#f2ede6',
    textMuted: '#aba296',
    gridStroke: 'rgba(242, 237, 230, 0.09)',
  },
  'clean-light': {
    id: 'clean-light',
    label: 'Editorial Paper',
    bg: '#f7f4ee',
    surface: '#ffffff',
    accent: '#0f766e',
    textPrimary: '#1f1b16',
    textMuted: '#6b6257',
    gridStroke: 'rgba(31, 27, 22, 0.09)',
  },
};
