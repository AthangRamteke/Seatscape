// Procedural geometry builders. Everything is generated from the venue config.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DEG, ellipsePoint, tierDepth, tierTop, type Vec3 } from '../data/layout'
import type { TierDef } from '../data/types'

const WHITE = new THREE.Color('#ffffff')
const TAU = Math.PI * 2

/** Collects quad strips swept along an angle range into one geometry. */
export class StripBuilder {
  private pos: number[] = []
  private col: number[] = []
  private uv: number[] = []
  private idx: number[] = []

  /** `uRepeat` = how many times a texture repeats along the strip. */
  strip(
    t0: number,
    t1: number,
    segments: number,
    a: (t: number) => Vec3,
    b: (t: number) => Vec3,
    color: THREE.Color = WHITE,
    uRepeat = 1,
  ) {
    const base = this.pos.length / 3
    for (let i = 0; i <= segments; i++) {
      const t = t0 + ((t1 - t0) * i) / segments
      this.pos.push(...a(t), ...b(t))
      this.col.push(color.r, color.g, color.b, color.r, color.g, color.b)
      const u = (uRepeat * i) / segments
      this.uv.push(u, 1, u, 0)
    }
    for (let i = 0; i < segments; i++) {
      const k = base + i * 2
      this.idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
    return this
  }

  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    return g
  }
}

const at = (tier: TierDef, depth: number, y: number) => (t: number) =>
  ellipsePoint(tier.innerA + depth, tier.innerB + depth, t, y)

// --- stands -----------------------------------------------------------------------

/** Concrete terraces for a whole tier: treads, risers, front and back walls. */
export function buildTierStructure(tier: TierDef, isUpper: boolean) {
  const sb = new StripBuilder()
  const tread = new THREE.Color('#9fa2a7')
  const riser = new THREE.Color('#6f737a')
  const wall = new THREE.Color('#d9d7d1')
  const facade = new THREE.Color('#3b4049')
  const under = new THREE.Color('#4a4e56')
  const N = 360
  for (let r = 0; r < tier.rows; r++) {
    const d0 = r * tier.rowDepth
    const d1 = (r + 1) * tier.rowDepth
    const y = tier.baseHeight + r * tier.riser
    sb.strip(0, TAU, N, at(tier, d0, y), at(tier, d1, y), tread)
    sb.strip(0, TAU, N, at(tier, d1, y), at(tier, d1, y + tier.riser), riser)
  }
  const depth = tierDepth(tier)
  const top = tierTop(tier)
  if (!isUpper) sb.strip(0, TAU, N, at(tier, 0, 0), at(tier, 0, tier.baseHeight), wall)
  // outer facade down to the ground
  sb.strip(0, TAU, N, at(tier, depth, top + 1.4), at(tier, depth, 0), isUpper ? facade : wall)
  if (isUpper) sb.strip(0, TAU, N, at(tier, 0, tier.baseHeight - 2.4), at(tier, depth, tier.baseHeight - 2.4), under)
  return sb.build()
}

/** Light-coloured stair strips along every aisle between blocks. */
export function buildAisles(tier: TierDef, anglesDeg: number[], widthDeg: number) {
  const sb = new StripBuilder()
  const col = new THREE.Color('#c9cbcf')
  for (const a of anglesDeg) {
    const t0 = (a - widthDeg / 2) * DEG
    const t1 = (a + widthDeg / 2) * DEG
    for (let r = 0; r < tier.rows; r++) {
      const y = tier.baseHeight + r * tier.riser + 0.01
      sb.strip(t0, t1, 2, at(tier, r * tier.rowDepth, y), at(tier, (r + 1) * tier.rowDepth, y), col)
      sb.strip(t0, t1, 2, at(tier, (r + 1) * tier.rowDepth - 0.01, y), at(tier, (r + 1) * tier.rowDepth - 0.01, y + tier.riser), col)
    }
  }
  return sb.build()
}

/** LED advertising ribbon on the upper tier's front fascia. */
export function buildLedRibbon(tier: TierDef) {
  return new StripBuilder()
    .strip(0, TAU, 360, at(tier, -0.06, tier.baseHeight - 0.2), at(tier, -0.06, tier.baseHeight - 2.3), WHITE, 26)
    .build()
}

/** Thin surface hovering just above a block's seats, used for picking + highlight. */
export function buildBlockHitArea(tier: TierDef, startDeg: number, endDeg: number) {
  const segs = Math.ceil(endDeg - startDeg) * 2
  return new StripBuilder()
    .strip(
      startDeg * DEG,
      endDeg * DEG,
      segs,
      at(tier, 0, tier.baseHeight + 1.0),
      at(tier, tierDepth(tier), tierTop(tier) + 1.0),
    )
    .build()
}

/** Glazed concourse bands on the outer facade (glow at night). */
export function buildFacadeGlass(tier: TierDef) {
  const d = tierDepth(tier) + 0.42 // just outside the Blender facade (generated facade is 0.3 m further in)
  return new StripBuilder()
    .strip(0, TAU, 360, at(tier, d, 6.8), at(tier, d, 3.2))
    .strip(0, TAU, 360, at(tier, d, 12.2), at(tier, d, 10.8))
    .build()
}

// --- roof ---------------------------------------------------------------------

export function roofDims(tier: TierDef) {
  const depth = tierDepth(tier)
  const top = tierTop(tier)
  return { outer: depth + 1.5, inner: depth - 15, yOuter: top + 5, yInner: top + 8 }
}

/** Cantilevered roof membrane above the upper tier. */
export function buildRoof(tier: TierDef) {
  const r = roofDims(tier)
  const edge = new THREE.Color('#2a3140')
  return new StripBuilder()
    .strip(0, TAU, 360, at(tier, r.outer, r.yOuter), at(tier, r.inner, r.yInner), new THREE.Color('#eef0f2'))
    .strip(0, TAU, 360, at(tier, r.inner, r.yInner), at(tier, r.inner, r.yInner - 1.4), edge)
    .build()
}

/** Ring of floodlight fixtures under the roof's inner edge. */
export function buildRoofLights(tier: TierDef) {
  const r = roofDims(tier)
  return new StripBuilder()
    .strip(0, TAU, 360, at(tier, r.inner + 0.3, r.yInner - 1.45), at(tier, r.inner + 2.2, r.yInner - 1.3))
    .build()
}

// --- small props --------------------------------------------------------------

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

/** A stadium seat (base, back, pedestal) facing +z. */
export function buildSeatGeometry() {
  const base = new THREE.BoxGeometry(0.46, 0.07, 0.4).translate(0, 0.42, 0.04)
  const back = new THREE.BoxGeometry(0.46, 0.44, 0.06).rotateX(-0.12).translate(0, 0.66, -0.17)
  const stem = new THREE.BoxGeometry(0.08, 0.4, 0.08).translate(0, 0.2, 0)
  return mergeGeometries([base, back, stem])!
}

/** Far-away seat: a single box. */
export function buildSeatLowGeometry() {
  return new THREE.BoxGeometry(0.46, 0.5, 0.4).translate(0, 0.62, -0.02)
}

/** Far-away spectator: one box, shirt-coloured (head omitted). */
export function buildSpectatorLow() {
  return paint(new THREE.BoxGeometry(0.36, 0.8, 0.34).translate(0, 0.82, -0.04), '#ffffff')
}

/** Seated spectator body: torso tinted by instance colour, dark legs. */
export function buildSpectatorBody() {
  const torso = paint(new THREE.CylinderGeometry(0.15, 0.19, 0.52, 7).translate(0, 0.74, -0.06), '#ffffff')
  const legs = paint(new THREE.BoxGeometry(0.34, 0.13, 0.42).translate(0, 0.52, 0.16), '#3a3f4b')
  const shins = paint(new THREE.BoxGeometry(0.3, 0.42, 0.12).translate(0, 0.25, 0.36), '#3a3f4b')
  return mergeGeometries([torso, legs, shins])!
}

export function buildSpectatorHead() {
  return new THREE.IcosahedronGeometry(0.115, 2).translate(0, 1.13, -0.05)
}

/** Two tree types, coloured with vertex colours so one material works. */
export function buildTreeGeometries() {
  const trunk = () => paint(new THREE.CylinderGeometry(0.3, 0.45, 3.2, 6).translate(0, 1.6, 0), '#5b4630')
  const broad = mergeGeometries([
    trunk(),
    paint(new THREE.IcosahedronGeometry(3.2, 0).scale(1, 0.85, 1).translate(0, 5.6, 0), '#4b7a3c'),
    paint(new THREE.IcosahedronGeometry(2.3, 0).translate(1.6, 6.8, 0.6), '#558a44'),
    paint(new THREE.IcosahedronGeometry(2.1, 0).translate(-1.4, 6.5, -0.8), '#44703a'),
  ])!
  const conifer = mergeGeometries([
    trunk(),
    paint(new THREE.ConeGeometry(3, 8, 7).translate(0, 6.5, 0), '#355f33'),
    paint(new THREE.ConeGeometry(2.2, 5.5, 7).translate(0, 9.8, 0), '#3f6d3a'),
  ])!
  return { broad, conifer }
}

/** Low-poly car facing +z. Body tinted by instance colour; glass and wheels dark. */
export function buildCarGeometry() {
  const body = paint(new THREE.BoxGeometry(1.8, 0.75, 4.3).translate(0, 0.62, 0), '#ffffff')
  const cabin = paint(new THREE.BoxGeometry(1.6, 0.62, 2.3).translate(0, 1.28, -0.2), '#1d2430')
  const wheels = [-1.4, 1.35].flatMap((z) =>
    [-0.85, 0.85].map((x) =>
      paint(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 6).rotateZ(Math.PI / 2).translate(x, 0.34, z), '#16181d'),
    ),
  )
  return mergeGeometries([body, cabin, ...wheels])!
}

// --- canvas textures -----------------------------------------------------------

function canvasTexture(c: HTMLCanvasElement, repeat = false) {
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  if (repeat) tex.wrapS = THREE.RepeatWrapping
  return tex
}

/** Mowing stripes, the square, and the 30-yard circle. */
export function makeFieldTexture(a: number, b: number) {
  const size = 2048
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  const stripes = 26
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#3d8a38' : '#4a9a43'
    ctx.fillRect((i * size) / stripes, 0, size / stripes + 1, size)
  }
  // subtle grass noise
  for (let i = 0; i < 60000; i++) {
    ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '20,60,20' : '120,170,90'},${Math.random() * 0.08})`
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2)
  }
  const px = (m: number, axis: number) => (m / axis) * (size / 2)
  // the square (other pitches), slightly paler
  ctx.fillStyle = 'rgba(190,200,120,0.25)'
  const sqW = px(22, a)
  const sqH = px(30, b)
  ctx.fillRect(size / 2 - sqW / 2, size / 2 - sqH / 2, sqW, sqH)
  // 30-yard (27.4 m) circle, dashed
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'
  ctx.lineWidth = 4
  ctx.setLineDash([22, 18])
  ctx.beginPath()
  ctx.ellipse(size / 2, size / 2, px(27.4, a), px(31, b), 0, 0, TAU)
  ctx.stroke()
  return canvasTexture(c)
}

export function makePitchTexture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 512
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, 128, 0)
  g.addColorStop(0, '#bfa46e')
  g.addColorStop(0.5, '#d4bb86')
  g.addColorStop(1, '#bfa46e')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 512)
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(110,80,45,${Math.random() * 0.14})`
    ctx.fillRect(Math.random() * 128, Math.random() * 512, 2, 2)
  }
  ctx.fillStyle = '#ffffff'
  for (const y of [48, 461]) ctx.fillRect(6, y, 116, 3) // popping creases
  for (const y of [24, 485]) ctx.fillRect(34, y, 60, 3) // bowling creases
  for (const x of [34, 91]) {
    ctx.fillRect(x, 24, 3, 27) // return creases
    ctx.fillRect(x, 461, 3, 27)
  }
  return canvasTexture(c)
}

const BRANDS = [
  { text: 'SEATSCAPE', bg: '#0b1220', fg: '#f5b942' },
  { text: 'MUMBAI MARINERS', bg: '#1d4ed8', fg: '#ffffff' },
  { text: 'T20 LEAGUE', bg: '#111827', fg: '#22d3ee' },
  { text: 'CHENNAI CHARGERS', bg: '#facc15', fg: '#111827' },
  { text: 'BOOK IN 3D', bg: '#be123c', fg: '#ffffff' },
]

/** Repeating LED advertising strip. */
export function makeLedTexture(height = 64) {
  const w = 2048
  const c = document.createElement('canvas')
  c.width = w
  c.height = height
  const ctx = c.getContext('2d')!
  const seg = w / BRANDS.length
  BRANDS.forEach((b, i) => {
    ctx.fillStyle = b.bg
    ctx.fillRect(i * seg, 0, seg, height)
    ctx.fillStyle = b.fg
    ctx.font = `800 ${Math.round(height * 0.5)}px Inter, Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(b.text, i * seg + seg / 2, height / 2 + 2)
  })
  // LED pixel grid
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, height)
  for (let y = 0; y < height; y += 4) ctx.fillRect(0, y, w, 1)
  return canvasTexture(c, true)
}

/** Window grid for distant buildings; lit windows glow at night via emissiveMap. */
export function makeWindowTextures() {
  const s = 256
  const base = document.createElement('canvas')
  const glow = document.createElement('canvas')
  base.width = base.height = glow.width = glow.height = s
  const b = base.getContext('2d')!
  const g = glow.getContext('2d')!
  b.fillStyle = '#9aa1ab'
  b.fillRect(0, 0, s, s)
  g.fillStyle = '#000'
  g.fillRect(0, 0, s, s)
  for (let y = 8; y < s; y += 16) {
    for (let x = 6; x < s; x += 12) {
      b.fillStyle = '#4b5563'
      b.fillRect(x, y, 7, 9)
      if (Math.random() < 0.45) {
        g.fillStyle = Math.random() < 0.7 ? '#ffd9a0' : '#cfe3ff'
        g.fillRect(x, y, 7, 9)
      }
    }
  }
  return { map: canvasTexture(base), emissiveMap: canvasTexture(glow) }
}

/** Flat elliptical ring (for boundary rope, plaza, road). */
export function buildEllipseRing(a0: number, b0: number, a1: number, b1: number, y = 0) {
  return new StripBuilder()
    .strip(0, TAU, 240, (t) => ellipsePoint(a0, b0, t, y), (t) => ellipsePoint(a1, b1, t, y))
    .build()
}

/** Vertical elliptical band, e.g. boundary advertising boards. */
export function buildEllipseWall(a: number, b: number, y0: number, y1: number, uRepeat = 1) {
  return new StripBuilder()
    .strip(0, TAU, 360, (t) => ellipsePoint(a, b, t, y1), (t) => ellipsePoint(a, b, t, y0), WHITE, uRepeat)
    .build()
}
