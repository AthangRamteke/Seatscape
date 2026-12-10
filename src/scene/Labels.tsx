// Floating stand labels ("North Stand · from ₹900"). The labels are plain DOM
// elements outside the canvas; StandLabelAnchors projects their 3D anchor points
// to the screen on every rendered frame and moves them.
import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { DEG, ellipsePoint, tierDepth, tierTop, type BlockLayout, type Vec3 } from '../data/layout'
import { inr } from '../state'

interface StandLabel {
  id: string
  name: string
  pos: Vec3
  from: number
}

export function useStandLabels(layouts: BlockLayout[]): StandLabel[] {
  return useMemo(() => {
    const byStand = new Map<string, BlockLayout[]>()
    for (const l of layouts) byStand.set(l.block.stand, [...(byStand.get(l.block.stand) ?? []), l])
    return [...byStand.entries()].map(([name, ls], i) => {
      const mid = (Math.min(...ls.map((l) => l.block.startDeg)) + Math.max(...ls.map((l) => l.block.endDeg))) / 2
      const outer = ls.reduce((a, l) => (l.tier.innerA > a.tier.innerA ? l : a), ls[0]).tier
      const d = tierDepth(outer) - 6
      return {
        id: `stand-label-${i}`,
        name: name.replace(' (Pavilion End)', ''),
        pos: ellipsePoint(outer.innerA + d, outer.innerB + d, mid * DEG, tierTop(outer) + 12),
        from: Math.min(...ls.map((l) => l.category.price)),
      }
    })
  }, [layouts])
}

const v = new THREE.Vector3()

/** Inside the Canvas: positions the DOM labels. */
export function StandLabelAnchors({ labels }: { labels: StandLabel[] }) {
  useFrame(({ camera, size }) => {
    for (const l of labels) {
      const el = document.getElementById(l.id)
      if (!el) continue
      v.set(...l.pos).project(camera)
      const behind = v.z > 1
      el.style.opacity = behind ? '0' : '1'
      el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`
    }
  })
  return null
}

/** Outside the Canvas: the label elements themselves. */
export function StandLabelOverlay({ labels, visible }: { labels: StandLabel[]; visible: boolean }) {
  return (
    <div className={`stand-labels ${visible ? '' : 'hidden'}`}>
      {labels.map((l) => (
        <div key={l.id} id={l.id} className="stand-label">
          <span className="stand-name">{l.name}</span>
          <span className="stand-price">from {inr(l.from)}</span>
        </div>
      ))}
    </div>
  )
}
