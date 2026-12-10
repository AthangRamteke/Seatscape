// Seats (one InstancedMesh per block) and invisible block pick areas.
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { BlockLayout } from '../data/layout'
import type { SeatStatus } from '../data/types'
import { STATUS_COLORS } from '../state'
import { buildBlockHitArea, buildSeatGeometry, buildSeatLowGeometry } from './geometry'
import { useLod } from './lod'

const seatGeometry = buildSeatGeometry()
const seatLowGeometry = buildSeatLowGeometry()
const seatMaterial = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 })
const noRaycast = () => null
const CLICK_DRAG_TOLERANCE = 6 // px; larger moves are camera drags, not clicks

const STATUS = Object.fromEntries(Object.entries(STATUS_COLORS).map(([k, v]) => [k, new THREE.Color(v)])) as Record<
  SeatStatus | 'selected',
  THREE.Color
>
const DIM = new THREE.Color('#2a2f37')
const SOLD_TINT = new THREE.Color('#141922')
const WHITE = new THREE.Color('#ffffff')
const tmpObj = new THREE.Object3D()
const tmpCol = new THREE.Color()

export type ColorMode = 'natural' | 'status' | 'dim'

interface SeatsProps {
  layout: BlockLayout
  statuses: Record<string, SeatStatus> | null
  selected: Set<string>
  colorMode: ColorMode
  hoveredSeatId: string | null
  interactive: boolean
  onSeatHover: (seatId: string | null) => void
  onSeatClick: (seatId: string) => void
}

export const BlockSeats = memo(function BlockSeats({
  layout,
  statuses,
  selected,
  colorMode,
  hoveredSeatId,
  interactive,
  onSeatHover,
  onSeatClick,
}: SeatsProps) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const invalidate = useThree((s) => s.invalidate)
  useLod(layout.block.id, layout.center, ref, seatGeometry, seatLowGeometry)

  useLayoutEffect(() => {
    const m = ref.current
    layout.seats.forEach((s, i) => {
      tmpObj.position.set(...s.pos)
      tmpObj.rotation.set(0, s.rotY, 0)
      tmpObj.updateMatrix()
      m.setMatrixAt(i, tmpObj.matrix)
    })
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }, [layout])

  useLayoutEffect(() => {
    const m = ref.current
    const natural = new THREE.Color(layout.category.color)
    layout.seats.forEach((s, i) => {
      const status: SeatStatus = statuses?.[s.id] ?? 'unavailable'
      if (selected.has(s.id)) tmpCol.copy(STATUS.selected)
      else if (colorMode === 'status') tmpCol.copy(STATUS[status])
      else {
        tmpCol.copy(natural)
        if (status === 'booked') tmpCol.lerp(SOLD_TINT, 0.5)
        if (colorMode === 'dim') tmpCol.lerp(DIM, 0.65)
      }
      if (s.id === hoveredSeatId) tmpCol.lerp(WHITE, 0.45)
      m.setColorAt(i, tmpCol)
    })
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    invalidate()
  }, [layout, statuses, selected, colorMode, hoveredSeatId, invalidate])

  const seatAt = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    e.instanceId === undefined ? null : layout.seats[e.instanceId]

  return (
    <instancedMesh
      ref={ref}
      args={[seatLowGeometry, seatMaterial, layout.seats.length]}
      receiveShadow
      raycast={interactive ? THREE.InstancedMesh.prototype.raycast : noRaycast}
      onPointerMove={(e) => {
        e.stopPropagation()
        const s = seatAt(e)
        if (s) onSeatHover(s.id)
      }}
      onPointerOut={() => onSeatHover(null)}
      onClick={(e) => {
        if (e.delta > CLICK_DRAG_TOLERANCE) return
        e.stopPropagation()
        const s = seatAt(e)
        if (s) onSeatClick(s.id)
      }}
    />
  )
})

interface HitProps {
  layout: BlockLayout
  hovered: boolean
  interactive: boolean
  onHover: (blockId: string, over: boolean) => void
  onSelect: (blockId: string) => void
}

export const BlockHitArea = memo(function BlockHitArea({ layout, hovered, interactive, onHover, onSelect }: HitProps) {
  const geo = useMemo(
    () => buildBlockHitArea(layout.tier, layout.block.startDeg + 0.3, layout.block.endDeg - 0.3),
    [layout],
  )
  const id = layout.block.id
  return (
    <mesh
      geometry={geo}
      renderOrder={10}
      raycast={interactive ? THREE.Mesh.prototype.raycast : noRaycast}
      onPointerOver={(e) => {
        e.stopPropagation()
        onHover(id, true)
      }}
      onPointerOut={() => onHover(id, false)}
      onClick={(e) => {
        if (e.delta > CLICK_DRAG_TOLERANCE) return
        e.stopPropagation()
        onSelect(id)
      }}
    >
      <meshBasicMaterial
        color="#ffd166"
        transparent
        opacity={hovered ? 0.34 : 0}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
})
