import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import type { BlockStats, SeatRef } from '../App'
import type { BlockLayout } from '../data/layout'
import type { EventInfo, SeatStatus, VenueConfig } from '../data/types'
import type { TimeOfDay } from '../scene/theme'
import { QUALITY_LABELS, type Quality } from '../scene/quality'
import { FEE_RATE, GST_ON_FEE, inr, MAX_SEATS, STATUS_COLORS, STATUS_LABELS, type Hover, type Mode } from '../state'

export function LoadingScreen({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  return (
    <div className="loading">
      <div className="brand big">Seatscape</div>
      {error ? (
        <>
          <p className="muted">Couldn't load the venue: {error}</p>
          <button className="btn primary" onClick={onRetry}>
            Try again
          </button>
        </>
      ) : (
        <>
          <div className="spinner" />
          <p className="muted">Loading stadium…</p>
        </>
      )}
    </div>
  )
}

export function Header({ event, venue }: { event: EventInfo; venue: VenueConfig }) {
  return (
    <header className="header glass">
      <div className="brand">Seatscape</div>
      <div className="divider" />
      <div className="event">
        <div className="event-title">{event.title}</div>
        <div className="muted small">
          {event.subtitle} · {venue.name}, {venue.city} · {event.dateLabel}
        </div>
      </div>
      {event.isDemo && <span className="demo-chip" title="Event, prices and availability are synthetic">Demo data</span>}
    </header>
  )
}

interface SidePanelProps {
  mode: Mode
  venue: VenueConfig
  layouts: BlockLayout[]
  activeLayout: BlockLayout | null
  blockStats: Map<string, BlockStats>
  statuses: Record<string, SeatStatus> | null
  focusSeat: SeatRef | null
  viewSeat: SeatRef | null
  selected: Set<string>
  seatIndex: Map<string, SeatRef>
  onOpenBlock: (id: string) => void
  onBack: () => void
  onToggleSeat: (id: string) => void
  onRemoveSeat: (id: string) => void
  onViewFromSeat: (id: string) => void
  previews: Record<string, string>
}

export function SidePanel(p: SidePanelProps) {
  return (
    <aside className="panel glass">
      <div className="panel-body">
        {p.mode === 'overview' && <OverviewContent {...p} />}
        {p.mode === 'block' && p.activeLayout && <BlockContent {...p} layout={p.activeLayout} />}
        {p.mode === 'seat' && p.viewSeat && <SeatViewContent {...p} seatRef={p.viewSeat} />}
      </div>
      {p.selected.size > 0 && <Summary selected={p.selected} seatIndex={p.seatIndex} onRemove={p.onRemoveSeat} />}
    </aside>
  )
}

function OverviewContent({ venue, layouts, blockStats, statuses, onOpenBlock }: SidePanelProps) {
  const byCategory = useMemo(() => {
    return venue.categories.map((c) => {
      const ls = layouts.filter((l) => l.category.id === c.id)
      const available = ls.reduce((n, l) => n + (blockStats.get(l.block.id)?.available ?? 0), 0)
      return { c, available }
    })
  }, [venue, layouts, blockStats])
  const stands = useMemo(() => [...new Set(layouts.map((l) => l.block.stand))], [layouts])
  return (
    <>
      <h2>Pick a block</h2>
      <p className="muted small">Click any block in the stadium to fly in, or choose one below.</p>
      <div className="cat-list">
        {byCategory.map(({ c, available }) => (
          <div key={c.id} className="cat-row">
            <span className="swatch" style={{ background: c.color }} />
            <span className="grow">{c.label}</span>
            <span className="muted small">{statuses ? `${available.toLocaleString('en-IN')} left` : '…'}</span>
            <span className="price">{inr(c.price)}</span>
          </div>
        ))}
      </div>
      {stands.map((stand) => (
        <div key={stand} className="stand-group">
          <div className="label">{stand}</div>
          <div className="block-grid">
            {layouts
              .filter((l) => l.block.stand === stand)
              .map((l) => {
                const st = blockStats.get(l.block.id)
                const pct = st ? st.available / st.total : 0
                return (
                  <button
                    key={l.block.id}
                    className="block-chip"
                    style={{ borderColor: l.category.color }}
                    onClick={() => onOpenBlock(l.block.id)}
                    title={`${l.block.name} · ${l.category.label} · ${inr(l.category.price)}`}
                  >
                    <span>{l.block.id}</span>
                    <span className="fill" style={{ width: `${pct * 100}%`, background: l.category.color }} />
                  </button>
                )
              })}
          </div>
        </div>
      ))}
    </>
  )
}

function middleSeat(layout: BlockLayout) {
  const row = Math.floor(layout.tier.rows / 2)
  const inRow = layout.seats.filter((s) => s.rowIndex === row)
  return inRow[Math.floor(inRow.length / 2)]
}

function BlockContent(p: SidePanelProps & { layout: BlockLayout }) {
  const { layout, blockStats, focusSeat, onBack, onViewFromSeat } = p
  const st = blockStats.get(layout.block.id)
  return (
    <>
      <button className="link" onClick={onBack}>
        ← All blocks
      </button>
      <h2>{layout.block.name}</h2>
      <p className="muted small">
        {layout.block.stand} · {layout.tier.label}
      </p>
      <div className="cat-row boxed">
        <span className="swatch" style={{ background: layout.category.color }} />
        <span className="grow">{layout.category.label}</span>
        <span className="price">{inr(layout.category.price)}</span>
      </div>
      {st && (
        <div className="avail">
          <div className="bar">
            <span style={{ width: `${(st.available / st.total) * 100}%` }} />
          </div>
          <span className="small muted">
            {st.available} of {st.total} seats available
          </span>
        </div>
      )}
      <button className="btn" onClick={() => onViewFromSeat(middleSeat(layout).id)}>
        View from this block
      </button>
      {focusSeat && focusSeat.layout.block.id === layout.block.id ? (
        <SeatCard {...p} seatRef={focusSeat} showView />
      ) : (
        <p className="hint">Click a green seat to select it. Drag to look around, scroll to zoom.</p>
      )}
    </>
  )
}

function SeatViewContent(p: SidePanelProps & { seatRef: SeatRef }) {
  return (
    <>
      <button className="link" onClick={p.onBack}>
        ← Back to {p.seatRef.layout.block.name}
      </button>
      <h2>View from {p.seatRef.seat.id}</h2>
      <p className="muted small">Live 3D view from this seat. Drag to look around.</p>
      <SeatCard {...p} seatRef={p.seatRef} showView={false} />
    </>
  )
}

function SeatCard({
  seatRef,
  statuses,
  selected,
  onToggleSeat,
  onViewFromSeat,
  showView,
  previews,
}: SidePanelProps & { seatRef: SeatRef; showView: boolean }) {
  const { seat, layout } = seatRef
  const isSel = selected.has(seat.id)
  const status: SeatStatus | 'selected' = isSel ? 'selected' : (statuses?.[seat.id] ?? 'unavailable')
  const canSelect = isSel || status === 'available'
  return (
    <div className="seat-card">
      {showView && (
        <button className="seat-preview" onClick={() => onViewFromSeat(seat.id)} title="Open the 3D view from this seat">
          {previews[seat.id] ? (
            <img src={previews[seat.id]} alt={`View from seat ${seat.id}`} />
          ) : (
            <span className="preview-loading">
              <span className="spinner small" /> Rendering view…
            </span>
          )}
          <span className="preview-tag">View from this seat</span>
        </button>
      )}
      <div className="seat-head">
        <div>
          <div className="seat-id">{seat.id}</div>
          <div className="muted small">
            Row {seat.rowLabel} · Seat {seat.num} · {layout.block.name}
          </div>
        </div>
        <span className="status-pill" style={{ color: STATUS_COLORS[status], borderColor: STATUS_COLORS[status] }}>
          {STATUS_LABELS[status]}
        </span>
      </div>
      <div className="kv">
        <span>Category</span>
        <span>{layout.category.label}</span>
      </div>
      <div className="kv">
        <span>Price</span>
        <span className="price">{inr(layout.category.price)}</span>
      </div>
      <div className="row-btns">
        {canSelect && (
          <button className={`btn ${isSel ? '' : 'primary'}`} onClick={() => onToggleSeat(seat.id)}>
            {isSel ? 'Remove seat' : 'Select seat'}
          </button>
        )}
        {showView && (
          <button className="btn" onClick={() => onViewFromSeat(seat.id)}>
            View from seat
          </button>
        )}
      </div>
    </div>
  )
}

function Summary({
  selected,
  seatIndex,
  onRemove,
}: {
  selected: Set<string>
  seatIndex: Map<string, SeatRef>
  onRemove: (id: string) => void
}) {
  const seats = [...selected].map((id) => seatIndex.get(id)!).filter(Boolean)
  const base = seats.reduce((n, s) => n + s.layout.category.price, 0)
  const fee = base * FEE_RATE
  const gst = fee * GST_ON_FEE
  return (
    <div className="summary">
      <div className="summary-head">
        <h3>Your seats</h3>
        <span className="muted small">
          {seats.length} / {MAX_SEATS}
        </span>
      </div>
      <div className="chips">
        {seats.map((s) => (
          <span key={s.seat.id} className="chip">
            {s.seat.id}
            <button aria-label={`Remove ${s.seat.id}`} onClick={() => onRemove(s.seat.id)}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="kv">
        <span>Tickets ({seats.length})</span>
        <span>{inr(base)}</span>
      </div>
      <div className="kv">
        <span>Convenience fee (6%)</span>
        <span>{inr(fee)}</span>
      </div>
      <div className="kv">
        <span>GST on fee (18%)</span>
        <span>{inr(gst)}</span>
      </div>
      <div className="kv total">
        <span>Total</span>
        <span>{inr(base + fee + gst)}</span>
      </div>
      <p className="hint small">Demo prices. Seat hold &amp; checkout arrive with the booking backend (next step).</p>
    </div>
  )
}

export function Legend({ mode, venue }: { mode: Mode; venue: VenueConfig }) {
  if (mode === 'block') {
    const keys = ['available', 'selected', 'held', 'booked', 'unavailable'] as const
    return (
      <div className="legend glass">
        {keys.map((k) => (
          <span key={k} className="legend-item">
            <span className="dot" style={{ background: STATUS_COLORS[k] }} />
            {STATUS_LABELS[k]}
          </span>
        ))}
      </div>
    )
  }
  return (
    <div className="legend glass">
      {venue.categories.map((c) => (
        <span key={c.id} className="legend-item">
          <span className="dot" style={{ background: c.color }} />
          {c.label}
        </span>
      ))}
      <span className="legend-item muted">Darker seats = sold</span>
    </div>
  )
}

export function ViewControls({
  mode,
  onReset,
  onBack,
  loading,
  timeOfDay,
  onToggleTime,
  quality,
  onToggleQuality,
}: {
  mode: Mode
  onReset: () => void
  onBack: () => void
  loading: boolean
  timeOfDay: TimeOfDay
  onToggleTime: () => void
  quality: Quality
  onToggleQuality: () => void
}) {
  return (
    <div className="controls">
      {mode !== 'overview' && (
        <button className="btn glass" onClick={onBack}>
          ← Back
        </button>
      )}
      <button className="btn glass" onClick={onReset}>
        Reset view
      </button>
      <button className="btn glass" onClick={onToggleTime} aria-label="Toggle day and night">
        {timeOfDay === 'night' ? '☀ Day' : '☾ Night'}
      </button>
      <button
        className="btn glass"
        onClick={onToggleQuality}
        title="High: sharper shadows, depth of field and texture relief, for dedicated graphics cards. Standard: smooth on laptops and phones."
      >
        Quality: {QUALITY_LABELS[quality]}
      </button>
      {loading && <span className="glass pill small">Loading availability…</span>}
    </div>
  )
}

export function Tooltip({
  hover,
  layoutById,
  seatIndex,
  statuses,
  blockStats,
}: {
  hover: Hover
  layoutById: Map<string, BlockLayout>
  seatIndex: Map<string, SeatRef>
  statuses: Record<string, SeatStatus> | null
  blockStats: Map<string, BlockStats>
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (ref.current) ref.current.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`
    }
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [])

  let content: ReactNode = null
  if (hover?.kind === 'block') {
    const l = layoutById.get(hover.blockId)
    const st = blockStats.get(hover.blockId)
    if (l)
      content = (
        <>
          <div className="tt-title">{l.block.name}</div>
          <div className="muted small">{l.block.stand}</div>
          <div className="tt-row">
            <span>{l.category.label}</span>
            <span className="price">{inr(l.category.price)}</span>
          </div>
          {st && statuses && <div className="small">{st.available} seats available</div>}
        </>
      )
  } else if (hover?.kind === 'seat') {
    const s = seatIndex.get(hover.seatId)
    const status = statuses?.[hover.seatId] ?? 'unavailable'
    if (s)
      content = (
        <>
          <div className="tt-title">
            Row {s.seat.rowLabel} · Seat {s.seat.num}
          </div>
          <div className="tt-row">
            <span style={{ color: STATUS_COLORS[status] }}>{STATUS_LABELS[status]}</span>
            <span className="price">{inr(s.layout.category.price)}</span>
          </div>
        </>
      )
  }
  return (
    <div ref={ref} className={`tooltip glass ${content ? 'show' : ''}`}>
      {content}
    </div>
  )
}

export function Toast({ message }: { message: string | null }) {
  return <div className={`toast glass ${message ? 'show' : ''}`}>{message}</div>
}
