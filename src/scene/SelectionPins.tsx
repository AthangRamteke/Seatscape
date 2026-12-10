// Blue map-pin markers above the seats you've selected; constant size on screen,
// so they stay findable from the overview.
import { useMemo } from 'react'
import * as THREE from 'three'
import type { SeatInfo } from '../data/layout'

function makePinTexture() {
  const s = 128
  const c = document.createElement('canvas')
  c.width = c.height = s
  const ctx = c.getContext('2d')!
  ctx.beginPath()
  ctx.arc(s / 2, s / 2 - 10, 38, Math.PI * 0.85, Math.PI * 2.15)
  ctx.lineTo(s / 2, s - 8)
  ctx.closePath()
  ctx.fillStyle = '#3b82f6'
  ctx.fill()
  ctx.lineWidth = 8
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(s / 2, s / 2 - 10, 13, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function SelectionPins({ seats, visible }: { seats: SeatInfo[]; visible: boolean }) {
  const material = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: makePinTexture(),
        sizeAttenuation: false,
        depthTest: false,
        transparent: true,
        toneMapped: false,
      }),
    [],
  )
  if (!visible) return null
  return (
    <group>
      {seats.map((s) => (
        <sprite
          key={s.id}
          material={material}
          position={[s.pos[0], s.pos[1] + 1.6, s.pos[2]]}
          center={[0.5, 0]}
          scale={[0.032, 0.032, 1]}
          renderOrder={20}
          raycast={() => null}
        />
      ))}
    </group>
  )
}
