// Match dressing: players, umpires and the big screen. Purely visual demo content.
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DEG, ellipsePoint } from '../data/layout'
import type { VenueConfig } from '../data/types'
import { roofDims } from './geometry'
import type { SceneTheme } from './theme'

const noRaycast = () => null

/** Adds a glow proportional to the surface's own colour (vertex × instance colour),
 *  standing in for floodlights hitting players from every side. */
function floodlitMaterial(vertexColors: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors, roughness: 0.6 })
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.45;',
    )
  }
  return m
}
const bodyMaterial = floodlitMaterial(true)
const headMaterial = floodlitMaterial(false)

function paint(g: THREE.BufferGeometry, c: string) {
  const geo = g.index ? g.toNonIndexed() : g
  const col = new THREE.Color(c)
  const n = geo.attributes.position.count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) arr.set([col.r, col.g, col.b], i * 3)
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  geo.deleteAttribute('uv')
  return geo
}

/** Standing figure, ~1.8 m. Kit takes the instance colour; shoes/hands darker. */
function buildPlayerBody() {
  return mergeGeometries([
    paint(new THREE.CapsuleGeometry(0.2, 0.55, 3, 8).translate(0, 1.22, 0), '#ffffff'), // torso
    paint(new THREE.CapsuleGeometry(0.085, 0.72, 2, 6).translate(-0.11, 0.48, 0), '#ffffff'), // legs
    paint(new THREE.CapsuleGeometry(0.085, 0.72, 2, 6).translate(0.11, 0.48, 0), '#ffffff'),
    paint(new THREE.CapsuleGeometry(0.06, 0.55, 2, 6).rotateZ(0.2).translate(-0.3, 1.18, 0), '#ffffff'), // arms
    paint(new THREE.CapsuleGeometry(0.06, 0.55, 2, 6).rotateZ(-0.2).translate(0.3, 1.18, 0), '#ffffff'),
    paint(new THREE.BoxGeometry(0.14, 0.08, 0.26).translate(-0.11, 0.04, 0.04), '#222222'), // shoes
    paint(new THREE.BoxGeometry(0.14, 0.08, 0.26).translate(0.11, 0.04, 0.04), '#222222'),
  ])!
}

const BAT = '#1d4ed8' // Mumbai Mariners batting
const FIELD = '#facc15' // Chennai Chargers fielding
const UMP = '#111827'

// [x, z, kit]  — pitch runs north-south; batter on strike at the south end
const PEOPLE: [number, number, string][] = [
  [0.6, 9.6, BAT], // striker
  [-0.8, -10.6, BAT], // non-striker
  [0.9, -14.5, FIELD], // bowler
  [0, 13.5, FIELD], // keeper
  [2.6, 15.5, FIELD], // slip
  [9, 13, FIELD], // gully
  [24, 4, FIELD], // point
  [27, -14, FIELD], // cover
  [11, -34, FIELD], // mid-off
  [-12, -32, FIELD], // mid-on
  [-28, -4, FIELD], // midwicket
  [-38, 44, FIELD], // fine leg
  [0, -12.8, UMP], // bowler's-end umpire
  [-26, 9.6, UMP], // square-leg umpire
]

export function Players() {
  const bodies = useRef<THREE.InstancedMesh>(null!)
  const heads = useRef<THREE.InstancedMesh>(null!)
  const bodyGeo = useMemo(buildPlayerBody, [])
  const headGeo = useMemo(() => new THREE.SphereGeometry(0.13, 12, 10).translate(0, 1.72, 0), [])
  useLayoutEffect(() => {
    const o = new THREE.Object3D()
    const c = new THREE.Color()
    PEOPLE.forEach(([x, z, kit], i) => {
      o.position.set(x, 0.03, z)
      // everyone faces the striker, except the striker who faces the bowler
      const tx = i === 0 ? 0 : 0.6
      const tz = i === 0 ? -10 : 9.6
      o.rotation.set(0, Math.atan2(tx - x, tz - z), 0)
      o.updateMatrix()
      bodies.current.setMatrixAt(i, o.matrix)
      heads.current.setMatrixAt(i, o.matrix)
      bodies.current.setColorAt(i, c.set(kit))
      heads.current.setColorAt(i, c.set(kit === UMP ? '#f8fafc' : kit)) // helmets / caps
    })
    for (const m of [bodies.current, heads.current]) {
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.computeBoundingSphere()
    }
  }, [])
  return (
    <group>
      <instancedMesh ref={bodies} args={[bodyGeo, bodyMaterial, PEOPLE.length]} castShadow raycast={noRaycast} />
      <instancedMesh ref={heads} args={[headGeo, headMaterial, PEOPLE.length]} castShadow raycast={noRaycast} />
    </group>
  )
}

function makeScoreTexture() {
  const w = 1024
  const h = 512
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#05070c'
  ctx.fillRect(0, 0, w, h)
  const font = (size: number, weight = 800) => `${weight} ${size}px Inter, Arial, sans-serif`
  // header bar
  ctx.fillStyle = '#1d4ed8'
  ctx.fillRect(0, 0, w / 2, 70)
  ctx.fillStyle = '#facc15'
  ctx.fillRect(w / 2, 0, w / 2, 70)
  ctx.font = font(38)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  ctx.fillText('MUMBAI MARINERS', w / 4, 37)
  ctx.fillStyle = '#111827'
  ctx.fillText('CHENNAI CHARGERS', (w * 3) / 4, 37)
  // score
  ctx.fillStyle = '#ffffff'
  ctx.font = font(150)
  ctx.fillText('142/3', w / 2, 190)
  ctx.font = font(48, 600)
  ctx.fillStyle = '#9aa4b2'
  ctx.fillText('16.2 OVERS  ·  CRR 8.69', w / 2, 290)
  ctx.fillStyle = '#f5b942'
  ctx.font = font(52, 700)
  ctx.fillText('NEED 27 FROM 22 BALLS', w / 2, 370)
  ctx.font = font(34, 600)
  ctx.fillStyle = '#6b7280'
  ctx.fillText('DEMO SCORE · NOT A REAL MATCH', w / 2, 455)
  // LED pixel grid
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h)
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/** Big screen standing on the south roof, facing the ground. */
export function BigScreen({ venue, theme }: { venue: VenueConfig; theme: SceneTheme }) {
  const tex = useMemo(makeScoreTexture, [])
  const tier = venue.tiers[venue.tiers.length - 1]
  const r = roofDims(tier)
  const d = (r.outer + r.inner) / 2
  const p = ellipsePoint(tier.innerA + d, tier.innerB + d, 180 * DEG, (r.yOuter + r.yInner) / 2)
  const W = 30
  const H = 15
  return (
    <group position={p} rotation-y={Math.atan2(-p[0], -p[2])}>
      <mesh position-y={H / 2 + 1} castShadow raycast={noRaycast}>
        <boxGeometry args={[W + 1.2, H + 1.2, 1]} />
        <meshStandardMaterial color="#1b2029" metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh position={[0, H / 2 + 1, 0.52]} raycast={noRaycast}>
        <planeGeometry args={[W, H]} />
        <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={theme.led * 0.9} />
      </mesh>
      {[-W / 3, W / 3].map((x) => (
        <mesh key={x} position={[x, 0, -0.6]} raycast={noRaycast}>
          <boxGeometry args={[0.8, 2.4, 0.8]} />
          <meshStandardMaterial color="#555c66" />
        </mesh>
      ))}
    </group>
  )
}
