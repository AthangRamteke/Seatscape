// MOCK API — stands in for the Django backend until it exists.
// Everything here is synthetic demo data. The UI only talks to these async
// functions, so swapping them for real `fetch('/api/...')` calls later
// changes nothing in the viewer.
import { buildLayout } from './layout'
import type { EventInfo, SeatStatus, VenueConfig } from './types'
import venueJson from './venues/marine-drive-oval.json'

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

// The venue lives in a JSON file so the Blender shell builder reads exactly the same numbers.
const DEMO_VENUE = venueJson as VenueConfig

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
