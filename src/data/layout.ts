// Turns a VenueConfig (pure data) into seat positions. The same function will
// run for any venue the Venue Studio produces — nothing here is stadium-specific.
import type { BlockDef, CategoryDef, TierDef, VenueConfig } from './types'

export const DEG = Math.PI / 180
export type Vec3 = [number, number, number]

export interface SeatInfo {
  id: string
  blockId: string
  rowLabel: string
  rowIndex: number
  num: number
  pos: Vec3
  rotY: number
}

export interface BlockLayout {
  block: BlockDef
  tier: TierDef
  category: CategoryDef
  seats: SeatInfo[]
  midTheta: number
  /** a point in the middle of the block, used to aim the camera */
  center: Vec3
}

/** Point on an ellipse. theta 0 = north (-z), increasing clockwise seen from above. */
export function ellipsePoint(A: number, B: number, theta: number, y: number): Vec3 {
  return [A * Math.sin(theta), y, -B * Math.cos(theta)]
}

/** Geometry of row r of a tier (seat centre line). */
export function rowLine(tier: TierDef, r: number) {
  const d = (r + 0.55) * tier.rowDepth
  return { A: tier.innerA + d, B: tier.innerB + d, y: tier.baseHeight + r * tier.riser }
}

export function tierDepth(tier: TierDef) {
  return tier.rows * tier.rowDepth
}

export function tierTop(tier: TierDef) {
  return tier.baseHeight + tier.rows * tier.riser
}

/** Evenly spaced angles along an elliptical arc, `pitch` metres apart. */
function anglesAlongArc(A: number, B: number, t0: number, t1: number, pitch: number): number[] {
  const N = 256
  const cum = [0]
  let prev = ellipsePoint(A, B, t0, 0)
  for (let i = 1; i <= N; i++) {
    const p = ellipsePoint(A, B, t0 + ((t1 - t0) * i) / N, 0)
    cum.push(cum[i - 1] + Math.hypot(p[0] - prev[0], p[2] - prev[2]))
    prev = p
  }
  const total = cum[N]
  const count = Math.floor(total / pitch)
  const margin = (total - count * pitch) / 2
  const out: number[] = []
  let j = 0
  for (let i = 0; i < count; i++) {
    const s = margin + pitch * (i + 0.5)
    while (j < N - 1 && cum[j + 1] < s) j++
    const f = (s - cum[j]) / (cum[j + 1] - cum[j])
    out.push(t0 + ((t1 - t0) * (j + f)) / N)
  }
  return out
}

const ROW_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ' // no I / O, like real venues

export function buildLayout(venue: VenueConfig): BlockLayout[] {
  const tiers = new Map(venue.tiers.map((t) => [t.id, t]))
  const cats = new Map(venue.categories.map((c) => [c.id, c]))
  return venue.blocks.map((block) => {
    const tier = tiers.get(block.tierId)!
    const category = cats.get(block.categoryId)!
    const half = venue.aisleDeg / 2
    const t0 = (block.startDeg + half) * DEG
    const t1 = (block.endDeg - half) * DEG
    const seats: SeatInfo[] = []
    for (let r = 0; r < tier.rows; r++) {
      const { A, B, y } = rowLine(tier, r)
      const rowLabel = ROW_LETTERS[r]
      anglesAlongArc(A, B, t0, t1, venue.seatPitch).forEach((theta, i) => {
        const pos = ellipsePoint(A, B, theta, y)
        seats.push({
          id: `${block.id}-${rowLabel}${i + 1}`,
          blockId: block.id,
          rowLabel,
          rowIndex: r,
          num: i + 1,
          pos,
          // face the centre of the ground
          rotY: Math.atan2(-pos[0], -pos[2]),
        })
      })
    }
    const midTheta = ((block.startDeg + block.endDeg) / 2) * DEG
    const mid = rowLine(tier, tier.rows / 2)
    return { block, tier, category, seats, midTheta, center: ellipsePoint(mid.A, mid.B, midTheta, mid.y) }
  })
}
