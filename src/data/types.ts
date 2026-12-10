// Shared data shapes. These mirror what the backend API will return later,
// so the 3D viewer never needs to know whether data is mock or real.

export type SeatStatus = 'available' | 'booked' | 'held' | 'unavailable'

export interface CategoryDef {
  id: string
  label: string
  price: number // INR per seat
  color: string // natural seat colour in the stadium
}

/** One ring of seating (lower tier, upper tier ...). Distances in metres. */
export interface TierDef {
  id: string
  label: string
  innerA: number // inner semi-axis along x (east-west)
  innerB: number // inner semi-axis along z (north-south)
  baseHeight: number // height of the first row's step
  rows: number
  rowDepth: number
  riser: number // height gained per row
}

/** A sellable block: an angular slice of a tier. 0° = north, clockwise. */
export interface BlockDef {
  id: string
  name: string
  stand: string
  tierId: string
  startDeg: number
  endDeg: number
  categoryId: string
}

export interface VenueConfig {
  id: string
  name: string
  city: string
  field: { a: number; b: number; boundaryA: number; boundaryB: number }
  seatPitch: number // metres between seat centres
  aisleDeg: number // gap between neighbouring blocks
  tiers: TierDef[]
  categories: CategoryDef[]
  blocks: BlockDef[]
  /** Optional Blender-built stadium shell (GLB). Without it the shell is generated in code. */
  shell?: { url: string }
}

export interface EventInfo {
  id: string
  title: string
  subtitle: string
  dateLabel: string
  venueId: string
  isDemo: boolean
}
