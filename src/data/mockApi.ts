// MOCK API — stands in for the Django backend until it exists.
// Everything here is synthetic demo data. The UI only talks to these async
// functions, so swapping them for real `fetch('/api/...')` calls later
// changes nothing in the viewer.
import { buildLayout } from './layout'
import type { BlockDef, EventInfo, SeatStatus, VenueConfig } from './types'

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

function makeBlocks(): BlockDef[] {
  const stands = [
    { id: 'N', name: 'North Stand', start: -45 },
    { id: 'E', name: 'East Stand', start: 45 },
    { id: 'S', name: 'South Stand', start: 135 },
    { id: 'W', name: 'West Stand (Pavilion End)', start: 225 },
  ]
  const blocks: BlockDef[] = []
  for (const [tierIdx, tierId] of ['L', 'U'].entries()) {
    let n = 1
    for (const s of stands) {
      for (let k = 0; k < 4; k++) {
        const id = `${tierIdx + 1}${String(n++).padStart(2, '0')}`
        const middle = k === 1 || k === 2
        let categoryId: string
        if (tierId === 'L') {
          categoryId = s.id === 'W' && middle ? 'pavilion' : s.id === 'E' || s.id === 'W' ? 'lower-square' : 'lower-straight'
        } else {
          categoryId = s.id === 'W' && middle ? 'pavilion-upper' : 'upper'
        }
        blocks.push({
          id,
          name: `Block ${id}`,
          stand: s.name,
          tierId,
          startDeg: s.start + k * 22.5,
          endDeg: s.start + (k + 1) * 22.5,
          categoryId,
        })
      }
    }
  }
  return blocks
}

const DEMO_VENUE: VenueConfig = {
  id: 'demo-arena',
  name: 'Seatscape Demo Arena',
  city: 'Mumbai',
  field: { a: 74, b: 66, boundaryA: 66, boundaryB: 58 },
  seatPitch: 0.56,
  aisleDeg: 1.6,
  tiers: [
    { id: 'L', label: 'Lower Tier', innerA: 74, innerB: 66, baseHeight: 1.6, rows: 20, rowDepth: 0.85, riser: 0.42 },
    { id: 'U', label: 'Upper Tier', innerA: 93, innerB: 85, baseHeight: 14, rows: 16, rowDepth: 0.9, riser: 0.56 },
  ],
  categories: [
    { id: 'pavilion', label: 'Pavilion', price: 4500, color: '#b8862b' },
    { id: 'lower-square', label: 'Lower · Square', price: 2200, color: '#b3242b' },
    { id: 'lower-straight', label: 'Lower · Straight', price: 1800, color: '#c8343a' },
    { id: 'pavilion-upper', label: 'Pavilion Upper', price: 1500, color: '#7a5a1f' },
    { id: 'upper', label: 'Upper Tier', price: 900, color: '#1f4fa0' },
  ],
  blocks: makeBlocks(),
}

const DEMO_EVENT: EventInfo = {
  id: 'demo-match-1',
  title: 'Mumbai Mariners vs Chennai Chargers',
  subtitle: 'T20 League · Demo fixture',
  dateLabel: 'Sat, 14 Feb · 7:30 PM',
  venueId: DEMO_VENUE.id,
  isDemo: true,
}

export async function fetchEvent(): Promise<EventInfo> {
  await delay(250)
  return DEMO_EVENT
}

export async function fetchVenue(venueId: string): Promise<VenueConfig> {
  await delay(350)
  if (venueId !== DEMO_VENUE.id) throw new Error(`Unknown venue ${venueId}`)
  return DEMO_VENUE
}

// --- synthetic availability --------------------------------------------------

function hash(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return ((h >>> 0) % 100000) / 100000
}

const DEMAND: Record<string, number> = {
  pavilion: 0.45,
  'lower-square': 0.55,
  'lower-straight': 0.42,
  'pavilion-upper': 0.35,
  upper: 0.28,
}

/** Seat status for every seat of the event. Deterministic, so reloads look the same. */
export async function fetchAvailability(eventId: string, venueId: string): Promise<Record<string, SeatStatus>> {
  await delay(500)
  const venue = await fetchVenue(venueId)
  const out: Record<string, SeatStatus> = {}
  for (const bl of buildLayout(venue)) {
    const blockDemand = DEMAND[bl.category.id] + (hash(eventId + bl.block.id) - 0.5) * 0.35
    for (const s of bl.seats) {
      // groups of ~5 seats sell together, front rows sell faster
      const chunk = hash(`${eventId}-${bl.block.id}-${s.rowIndex}-${Math.floor(s.num / 5)}`)
      const rowBoost = (1 - s.rowIndex / bl.tier.rows) * 0.18
      const r = hash(eventId + s.id)
      let status: SeatStatus = 'available'
      if (chunk < blockDemand + rowBoost && r < 0.9) status = 'booked'
      else if (r < 0.025) status = 'held'
      else if (r > 0.992) status = 'unavailable'
      out[s.id] = status
    }
  }
  return out
}
