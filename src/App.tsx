import { useCallback, useEffect, useMemo, useState } from 'react'
import { buildLayout, type BlockLayout, type SeatInfo } from './data/layout'
import { fetchAvailability, fetchEvent, fetchVenue } from './data/mockApi'
import type { EventInfo, SeatStatus, VenueConfig } from './data/types'
import { StadiumScene } from './scene/StadiumScene'
import type { TimeOfDay } from './scene/theme'
import { initialQuality, saveQuality, type Quality } from './scene/quality'
import { blockView, MAX_SEATS, overviewView, seatView, type CameraView, type Hover, type Mode } from './state'
import { Header, Legend, LoadingScreen, SidePanel, Toast, Tooltip, ViewControls } from './ui/Overlay'

export interface SeatRef {
  seat: SeatInfo
  layout: BlockLayout
}

export interface BlockStats {
  available: number
  total: number
}

export default function App() {
  const [event, setEvent] = useState<EventInfo | null>(null)
  const [venue, setVenue] = useState<VenueConfig | null>(null)
  const [statuses, setStatuses] = useState<Record<string, SeatStatus> | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [mode, setMode] = useState<Mode>('overview')
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null)
  const [focusSeatId, setFocusSeatId] = useState<string | null>(null)
  const [viewSeatId, setViewSeatId] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [hover, setHover] = useState<Hover>(null)
  const [cameraView, setCameraView] = useState<CameraView>(overviewView)
  const [toast, setToast] = useState<string | null>(null)
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('night')
  const [quality, setQuality] = useState<Quality>(initialQuality)
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const onPreview = useCallback((seatId: string, url: string) => setPreviews((p) => ({ ...p, [seatId]: url })), [])

  const load = useCallback(async () => {
    setError(null)
    try {
      const ev = await fetchEvent()
      setEvent(ev)
      const v = await fetchVenue(ev.venueId)
      setVenue(v)
      setStatuses(await fetchAvailability(ev.id, v.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const layouts = useMemo(() => (venue ? buildLayout(venue) : []), [venue])
  const layoutById = useMemo(() => new Map(layouts.map((l) => [l.block.id, l])), [layouts])
  const seatIndex = useMemo(() => {
    const m = new Map<string, SeatRef>()
    for (const layout of layouts) for (const seat of layout.seats) m.set(seat.id, { seat, layout })
    return m
  }, [layouts])
  const selectedSeats = useMemo(
    () => [...selected].map((id) => seatIndex.get(id)?.seat).filter((s): s is SeatInfo => !!s),
    [selected, seatIndex],
  )
  const blockStats = useMemo(() => {
    const m = new Map<string, BlockStats>()
    for (const l of layouts) {
      const available = statuses ? l.seats.filter((s) => statuses[s.id] === 'available').length : 0
      m.set(l.block.id, { available, total: l.seats.length })
    }
    return m
  }, [layouts, statuses])

  const flash = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 2600)
  }, [])

  // --- navigation -------------------------------------------------------------
  const goOverview = useCallback(() => {
    setMode('overview')
    setActiveBlockId(null)
    setFocusSeatId(null)
    setViewSeatId(null)
    setHover(null)
    setCameraView(overviewView())
  }, [])

  const openBlock = useCallback(
    (blockId: string) => {
      const l = layoutById.get(blockId)
      if (!l) return
      setMode('block')
      setActiveBlockId(blockId)
      setFocusSeatId(null)
      setViewSeatId(null)
      setHover(null)
      setCameraView(blockView(l))
    },
    [layoutById],
  )

  const viewFromSeat = useCallback(
    (seatId: string) => {
      const ref = seatIndex.get(seatId)
      if (!ref) return
      setMode('seat')
      setActiveBlockId(ref.layout.block.id)
      setViewSeatId(seatId)
      setHover(null)
      setCameraView(seatView(ref.seat))
    },
    [seatIndex],
  )

  const back = useCallback(() => {
    if (mode === 'seat' && activeBlockId) openBlock(activeBlockId)
    else if (mode === 'block') goOverview()
  }, [mode, activeBlockId, openBlock, goOverview])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && back()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [back])

  // --- selection ----------------------------------------------------------------
  const toggleSeat = useCallback(
    (seatId: string) => {
      setFocusSeatId(seatId)
      const status = statuses?.[seatId]
      setSelected((prev) => {
        if (prev.has(seatId)) {
          const next = new Set(prev)
          next.delete(seatId)
          return next
        }
        if (status !== 'available') return prev
        if (prev.size >= MAX_SEATS) {
          flash(`You can select up to ${MAX_SEATS} seats per booking`)
          return prev
        }
        return new Set(prev).add(seatId)
      })
    },
    [statuses, flash],
  )

  const removeSeat = useCallback((seatId: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      next.delete(seatId)
      return next
    })
  }, [])

  // --- hover ----------------------------------------------------------------------
  const onBlockHover = useCallback((blockId: string, over: boolean) => {
    setHover((h) => {
      if (over) return h?.kind === 'block' && h.blockId === blockId ? h : { kind: 'block', blockId }
      return h?.kind === 'block' && h.blockId === blockId ? null : h
    })
  }, [])

  const onSeatHover = useCallback((seatId: string | null) => {
    setHover((h) => {
      if (seatId === null) return h?.kind === 'seat' ? null : h
      return h?.kind === 'seat' && h.seatId === seatId ? h : { kind: 'seat', seatId }
    })
  }, [])

  useEffect(() => {
    document.body.style.cursor = hover ? 'pointer' : ''
  }, [hover])

  if (error) return <LoadingScreen error={error} onRetry={load} />
  if (!event || !venue) return <LoadingScreen />

  return (
    <div className="app">
      <StadiumScene
        venue={venue}
        layouts={layouts}
        statuses={statuses}
        selected={selected}
        mode={mode}
        activeBlockId={activeBlockId}
        viewSeatId={viewSeatId}
        timeOfDay={timeOfDay}
        quality={quality}
        previewSeat={focusSeatId && mode === 'block' && !previews[focusSeatId] ? (seatIndex.get(focusSeatId)?.seat ?? null) : null}
        selectedSeats={selectedSeats}
        onPreview={onPreview}
        hover={hover}
        cameraView={cameraView}
        onBlockHover={onBlockHover}
        onBlockSelect={openBlock}
        onSeatHover={onSeatHover}
        onSeatClick={toggleSeat}
      />
      <Header event={event} venue={venue} />
      <SidePanel
        mode={mode}
        venue={venue}
        layouts={layouts}
        activeLayout={activeBlockId ? (layoutById.get(activeBlockId) ?? null) : null}
        blockStats={blockStats}
        statuses={statuses}
        focusSeat={focusSeatId ? (seatIndex.get(focusSeatId) ?? null) : null}
        viewSeat={viewSeatId ? (seatIndex.get(viewSeatId) ?? null) : null}
        selected={selected}
        seatIndex={seatIndex}
        onOpenBlock={openBlock}
        onBack={back}
        onToggleSeat={toggleSeat}
        onRemoveSeat={removeSeat}
        onViewFromSeat={viewFromSeat}
        previews={previews}
      />
      <Legend mode={mode} venue={venue} />
      <ViewControls
        mode={mode}
        onReset={goOverview}
        onBack={back}
        loading={!statuses}
        timeOfDay={timeOfDay}
        onToggleTime={() => {
          setTimeOfDay((t) => (t === 'day' ? 'night' : 'day'))
          setPreviews({})
        }}
        quality={quality}
        onToggleQuality={() => {
          const next = quality === 'high' ? 'standard' : 'high'
          saveQuality(next)
          setQuality(next)
          setPreviews({})
        }}
      />
      <Tooltip hover={hover} layoutById={layoutById} seatIndex={seatIndex} statuses={statuses} blockStats={blockStats} />
      <Toast message={toast} />
    </div>
  )
}
