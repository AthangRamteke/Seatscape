import { ellipsePoint, rowLine, type BlockLayout, type SeatInfo, type Vec3 } from './data/layout'
import type { SeatStatus } from './data/types'

export type Mode = 'overview' | 'block' | 'seat'

export type Hover = { kind: 'block'; blockId: string } | { kind: 'seat'; seatId: string } | null

export interface CameraView {
  kind: Mode
  position: Vec3
  target: Vec3
  nonce: number
}

export const STATUS_COLORS: Record<SeatStatus | 'selected', string> = {
  available: '#22c55e',
  booked: '#ef4444',
  held: '#eab308',
  selected: '#3b82f6',
  unavailable: '#6b7280',
}

export const STATUS_LABELS: Record<SeatStatus | 'selected', string> = {
  available: 'Available',
  booked: 'Booked',
  held: 'Temporarily held',
  selected: 'Your selection',
  unavailable: 'Unavailable',
}

export const MAX_SEATS = 8
export const FEE_RATE = 0.06 // demo convenience fee
export const GST_ON_FEE = 0.18

let nonce = 0

export function overviewView(): CameraView {
  // Desktop: the side panel is on the right, so shift the stadium left.
  // Phone: the panel is a bottom sheet, so pull back and lift the stadium up.
  const narrow = typeof window !== 'undefined' && window.innerWidth < 760
  return narrow
    ? { kind: 'overview', position: [0, 400, 430], target: [0, 0, 95], nonce: ++nonce }
    : { kind: 'overview', position: [150, 215, 225], target: [48, 0, 12], nonce: ++nonce }
}

/** Camera hovers over the field, looking into the block. */
export function blockView(bl: BlockLayout): CameraView {
  const mid = rowLine(bl.tier, bl.tier.rows / 2)
  const back = bl.tier.innerA > 80 ? 34 : 30
  const position = ellipsePoint(bl.tier.innerA - back, bl.tier.innerB - back, bl.midTheta, mid.y + 15)
  return { kind: 'block', position, target: bl.center, nonce: ++nonce }
}

/** Eye height above the seat, looking at the middle of the pitch. */
export function seatView(seat: SeatInfo): CameraView {
  const eye: Vec3 = [seat.pos[0], seat.pos[1] + 1.15, seat.pos[2]]
  const dir = [-eye[0], 1 - eye[1], -eye[2]]
  const len = Math.hypot(dir[0], dir[1], dir[2])
  const target: Vec3 = [eye[0] + (dir[0] / len) * 0.5, eye[1] + (dir[1] / len) * 0.5, eye[2] + (dir[2] / len) * 0.5]
  return { kind: 'seat', position: eye, target, nonce: ++nonce }
}

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN')
