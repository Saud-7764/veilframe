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
    label: 'Obsidian Cyan',
    bg: '#070B14',
    surface: '#11192B',
    accent: '#22D3EE',
    textPrimary: '#F8FAFC',
    textMuted: '#94A3B8',
    gridStroke: 'rgba(34, 211, 238, 0.12)',
  },
  'emerald-dark': {
    id: 'emerald-dark',
    label: 'Emerald Dark',
    bg: '#06120E',
    surface: '#0E241C',
    accent: '#34D399',
    textPrimary: '#ECFDF5',
    textMuted: '#A7F3D0',
    gridStroke: 'rgba(52, 211, 153, 0.14)',
  },
  'solar-amber': {
    id: 'solar-amber',
    label: 'Solar Amber',
    bg: '#130D06',
    surface: '#23180B',
    accent: '#FBBF24',
    textPrimary: '#FFFBEB',
    textMuted: '#FDE68A',
    gridStroke: 'rgba(251, 191, 36, 0.13)',
  },
  'clean-light': {
    id: 'clean-light',
    label: 'Clean Light',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    accent: '#0284C7',
    textPrimary: '#0F172A',
    textMuted: '#475569',
    gridStroke: 'rgba(2, 132, 199, 0.10)',
  },
};
