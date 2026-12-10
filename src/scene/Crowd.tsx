// Spectators sitting in booked seats. One body + one head InstancedMesh per block,
// so each block can switch detail level on its own (see lod.tsx). Hidden for the
// block you're inspecting so seat colours stay readable.
import { useThree } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { BlockLayout, SeatInfo } from '../data/layout'
import type { SeatStatus } from '../data/types'
import { buildSpectatorBody, buildSpectatorHead, buildSpectatorLow } from './geometry'
import { useLod } from './lod'

const bodyGeo = buildSpectatorBody()
const lowGeo = buildSpectatorLow()
const headGeo = buildSpectatorHead()
const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
const headMat = new THREE.MeshStandardMaterial({ roughness: 0.7 })
const noRaycast = () => null

// team colours dominate, with some neutrals
const SHIRTS = ['#1d4ed8', '#1e40af', '#2563eb', '#facc15', '#eab308', '#f8fafc', '#ef4444', '#111827', '#f97316', '#0ea5e9']
const SHIRT_WEIGHTS = [5, 3, 3, 5, 3, 3, 1, 2, 1, 1]
const SHIRT_TOTAL = SHIRT_WEIGHTS.reduce((a, b) => a + b, 0)
const SKINS = ['#8d5a3c', '#a86f4c', '#c08a63', '#6f4630', '#d2a27f', '#5a3a28']

function hash01(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}

interface Props {
  layouts: BlockLayout[]
  statuses: Record<string, SeatStatus> | null
  hiddenBlockId: string | null
  hiddenSeatId: string | null
}

export function Crowd({ layouts, statuses, hiddenBlockId, hiddenSeatId }: Props) {
  if (!statuses) return null
  return (
    <group>
      {layouts.map((l) => (
        <BlockCrowd
          key={l.block.id}
          layout={l}
          statuses={statuses}
          hidden={l.block.id === hiddenBlockId}
          hiddenSeatId={hiddenSeatId?.startsWith(l.block.id + '-') ? hiddenSeatId : null}
        />
      ))}
    </group>
  )
}

const BlockCrowd = memo(function BlockCrowd({
  layout,
  statuses,
  hidden,
  hiddenSeatId,
}: {
  layout: BlockLayout
  statuses: Record<string, SeatStatus>
  hidden: boolean
  hiddenSeatId: string | null
}) {
  const bodies = useRef<THREE.InstancedMesh>(null)
  const heads = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((s) => s.invalidate)
  useLod(layout.block.id, layout.center, bodies, bodyGeo, lowGeo)
  useLod(layout.block.id, layout.center, heads, headGeo, null)

  const people = useMemo<SeatInfo[]>(
    () => layout.seats.filter((s) => statuses[s.id] === 'booked'),
    [layout, statuses],
  )

  useLayoutEffect(() => {
    const b = bodies.current
    const h = heads.current
    if (!b || !h) return
    const o = new THREE.Object3D()
    const c = new THREE.Color()
    people.forEach((s, i) => {
      const r = hash01(s.id)
      o.position.set(...s.pos)
      o.rotation.set(0, s.rotY + (r - 0.5) * 0.35, 0)
      o.scale.setScalar(s.id === hiddenSeatId ? 0 : 0.92 + r * 0.16)
      o.updateMatrix()
      b.setMatrixAt(i, o.matrix)
      h.setMatrixAt(i, o.matrix)
      let pick = hash01(s.id + 'shirt') * SHIRT_TOTAL
      let k = 0
      while ((pick -= SHIRT_WEIGHTS[k]) > 0) k++
      b.setColorAt(i, c.set(SHIRTS[k]))
      h.setColorAt(i, c.set(SKINS[Math.floor(hash01(s.id + 'skin') * SKINS.length)]))
    })
    for (const m of [b, h]) {
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.computeBoundingSphere()
    }
    invalidate()
  }, [people, hiddenSeatId, invalidate])

  if (!people.length) return null
  return (
    <group name={`crowd-${layout.block.id}`} visible={!hidden}>
      <instancedMesh ref={bodies} args={[lowGeo, bodyMat, people.length]} raycast={noRaycast} />
      <instancedMesh ref={heads} args={[headGeo, headMat, people.length]} raycast={noRaycast} visible={false} />
    </group>
  )
})
