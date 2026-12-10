// Render quality: "high" for dedicated GPUs (NVIDIA, AMD, Apple silicon),
// "standard" for integrated / mobile graphics. The choice is remembered.
import { detectLowPower } from './lod'

export type Quality = 'high' | 'standard'

const KEY = 'seatscape.quality'

export function initialQuality(): Quality {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'high' || saved === 'standard') return saved
  } catch {
    // storage blocked: fall through to detection
  }
  return detectLowPower() ? 'standard' : 'high'
}

export function saveQuality(q: Quality) {
  try {
    localStorage.setItem(KEY, q)
  } catch {
    // ignore
  }
}

export const QUALITY_LABELS: Record<Quality, string> = { high: 'High', standard: 'Standard' }
