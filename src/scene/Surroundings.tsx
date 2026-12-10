// Sky, lights, field, ground dressing, trees, cars, street lamps, distant city.
import { Environment, Lightformer, Stars } from '@react-three/drei'
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { ellipsePoint } from '../data/layout'
import type { VenueConfig } from '../data/types'
import {
  buildCarGeometry,
  buildEllipseRing,
  buildEllipseWall,
  buildTreeGeometries,
  makeFieldTexture,
  makeLedTexture,
  makePitchTexture,
  makeWindowTextures,
} from './geometry'
import { useSurfaceMaterial } from './materials'
import type { Quality } from './quality'
import type { SceneTheme, TimeOfDay } from './theme'

const noRaycast = () => null
const TOWER_ANGLES = [45, 135, 225, 315]
const TOWER_RADII: [number, number] = [124, 116]
const TOWER_HEIGHT = 62

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

/** Keeps an instanced mesh's matrices/colours in one place. */
function useInstances(
  ref: RefObject<THREE.InstancedMesh | null>,
  items: { m: THREE.Matrix4; c?: THREE.Color }[],
) {
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m)
      if (it.c) mesh.setColorAt(i, it.c)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [ref, items])
}

function matrix(pos: [number, number, number], rotY = 0, scale: [number, number, number] = [1, 1, 1]) {
  const o = new THREE.Object3D()
  o.position.set(...pos)
  o.rotation.set(0, rotY, 0)
  o.scale.set(...scale)
  o.updateMatrix()
  return o.matrix.clone()
}

// --- lights ----------------------------------------------------------------------

export function Lights({
  theme,
  timeOfDay,
  lowPower,
}: {
  theme: SceneTheme
  timeOfDay: TimeOfDay
  lowPower: boolean
}) {
  const shadowSize = lowPower ? 2048 : 4096
  const target = useMemo(() => new THREE.Object3D(), [])
  return (
    <>
      {timeOfDay === 'day' ? (
        // Real sky photo (Poly Haven HDRI, CC0): it is the backdrop and it lights the scene
        <Environment files="/hdri/day_sky_2k.hdr" background environmentIntensity={theme.env} backgroundIntensity={theme.skyIntensity} />
      ) : (
        <>
          <color attach="background" args={['#060a14']} />
          <Stars radius={1800} depth={300} count={4000} factor={18} saturation={0} fade speed={0.3} />
        </>
      )}
      <fog attach="fog" args={[theme.fog, theme.fogNear, theme.fogFar]} />
      {/* low-power GPUs skip reflections and tower spots; a brighter hemisphere makes up for it */}
      <hemisphereLight args={[theme.hemiSky, theme.hemiGround, theme.hemi * (lowPower && timeOfDay === 'night' ? 1.6 : 1)]} />
      {timeOfDay === 'day' ? (
        <directionalLight
          position={theme.keyPos}
          color={theme.keyColor}
          intensity={theme.key}
          castShadow
          shadow-mapSize={[shadowSize, shadowSize]}
          shadow-camera-left={-150}
          shadow-camera-right={150}
          shadow-camera-top={150}
          shadow-camera-bottom={-150}
          shadow-camera-near={20}
          shadow-camera-far={650}
          shadow-bias={-0.0004}
          shadow-normalBias={0.4}
        />
      ) : (
        // At night the key light is the combined floodlight wash: a cone that
        // covers the bowl only, so the city outside stays dark.
        <spotLight
          position={theme.keyPos}
          target={target}
          color={theme.keyColor}
          intensity={theme.key}
          angle={0.47}
          penumbra={0.35}
          decay={0}
          distance={0}
          castShadow
          shadow-mapSize={[shadowSize, shadowSize]}
          shadow-camera-near={60}
          shadow-camera-far={500}
          shadow-bias={-0.0004}
          shadow-normalBias={0.4}
        />
      )}
      <primitive object={target} />
      {/* floodlight fill from all sides of the ground, so players aren't silhouettes */}
      {timeOfDay === 'night' && <pointLight position={[0, 45, 0]} intensity={0.9} decay={0} distance={0} color="#fff4e0" />}
      {!lowPower &&
        theme.spots > 0 &&
        TOWER_ANGLES.map((deg) => {
          const p = ellipsePoint(...TOWER_RADII, deg * THREE.MathUtils.DEG2RAD, TOWER_HEIGHT)
          return (
            <spotLight
              key={deg}
              position={p}
              target={target}
              intensity={theme.spots}
              color="#fff6e5"
              angle={0.3}
              penumbra={0.6}
              decay={0}
              distance={0}
            />
          )
        })}
      {!lowPower && timeOfDay === 'night' && (
      <Environment resolution={128} frames={1} environmentIntensity={theme.env}>
        <Lightformer form="rect" intensity={2} position={[0, 60, 0]} rotation-x={Math.PI / 2} scale={[300, 300, 1]} />
        <Lightformer form="ring" intensity={3} position={[200, 80, -150]} scale={60} />
        <Lightformer form="rect" intensity={1} color="#9ec5ff" position={[-200, 40, 120]} scale={[200, 60, 1]} />
      </Environment>
      )}
    </>
  )
}

// --- field & ground ------------------------------------------------------------------

export function Ground({ venue, theme, quality }: { venue: VenueConfig; theme: SceneTheme; quality: Quality }) {
  const lawn = useSurfaceMaterial('grass', { tile: 5, colorStrength: 0.9, normalStrength: 0.7 }, { color: '#5d7741', roughness: 1 }, quality)
  const plazaMat = useSurfaceMaterial('concrete', { tile: 4, colorStrength: 0.9, normalStrength: 0.6 }, { color: '#bdb7ab', roughness: 1, side: THREE.DoubleSide }, quality)
  const roadMat = useSurfaceMaterial('concrete', { tile: 2.5, colorStrength: 0.8, normalStrength: 0.5 }, { color: '#34383e', roughness: 0.9, side: THREE.DoubleSide }, quality)
  const { a, b, boundaryA, boundaryB } = venue.field
  const fieldTex = useMemo(() => makeFieldTexture(a, b), [a, b])
  // mowing stripes and markings stay in the painted field texture; real grass adds the blades
  const fieldMat = useSurfaceMaterial('grass', { tile: 2.2, colorStrength: 0.55, normalStrength: 0.5, roughStrength: 0.5 }, { roughness: 0.95, envMapIntensity: 0.2 }, quality)
  useMemo(() => {
    fieldMat.map = fieldTex
    fieldMat.needsUpdate = true
  }, [fieldMat, fieldTex])
  const pitchTex = useMemo(() => makePitchTexture(), [])
  const boardTex = useMemo(() => makeLedTexture(48), [])
  const rope = useMemo(() => buildEllipseRing(boundaryA, boundaryB, boundaryA + 0.4, boundaryB + 0.4, 0.06), [boundaryA, boundaryB])
  const boards = useMemo(() => buildEllipseWall(a - 1.4, b - 1.4, 0.05, 1.05, 34), [a, b])
  const plaza = useMemo(() => buildEllipseRing(106, 98, 142, 134, 0.02), [])
  const road = useMemo(() => buildEllipseRing(150, 142, 162, 154, 0.03), [])
  const roadLine = useMemo(() => buildEllipseRing(155.8, 147.8, 156.2, 148.2, 0.04), [])
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.05} material={lawn} receiveShadow raycast={noRaycast}>
        <circleGeometry args={[2200, 64]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.03} scale={[a, b, 1]} material={fieldMat} receiveShadow raycast={noRaycast}>
        <circleGeometry args={[1, 128]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.05} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[3.05, 22]} />
        <meshStandardMaterial map={pitchTex} roughness={1} envMapIntensity={0.2} />
      </mesh>
      <Stumps />
      <mesh geometry={rope} raycast={noRaycast}>
        <meshBasicMaterial color="#f5f5f5" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={boards} raycast={noRaycast}>
        <meshStandardMaterial
          map={boardTex}
          emissiveMap={boardTex}
          emissive="#ffffff"
          emissiveIntensity={theme.led}
          side={THREE.DoubleSide}
          toneMapped
        />
      </mesh>
      <Sightscreens b={b} />
      <mesh geometry={plaza} material={plazaMat} receiveShadow raycast={noRaycast} />
      <mesh geometry={road} material={roadMat} receiveShadow raycast={noRaycast} />
      <mesh geometry={roadLine} raycast={noRaycast}>
        <meshBasicMaterial color="#e5e1c9" side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

function Stumps() {
  return (
    <group>
      {[-10.06, 10.06].flatMap((z) =>
        [-0.11, 0, 0.11].map((x) => (
          <mesh key={`${z}${x}`} position={[x, 0.36, z]} castShadow raycast={noRaycast}>
            <cylinderGeometry args={[0.018, 0.018, 0.71, 6]} />
            <meshStandardMaterial color="#f4efe2" />
          </mesh>
        )),
      )}
    </group>
  )
}

/** Black sightscreens behind the bowler's arm at both ends (pitch runs north-south). */
function Sightscreens({ b }: { b: number }) {
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, 2.5, s * (b - 2.4)]} castShadow receiveShadow raycast={noRaycast}>
          <boxGeometry args={[18, 5, 0.3]} />
          <meshStandardMaterial color="#0d0f13" roughness={0.9} />
        </mesh>
      ))}
    </group>
  )
}

// --- surroundings ------------------------------------------------------------------

export function Trees() {
  const broadRef = useRef<THREE.InstancedMesh>(null)
  const conRef = useRef<THREE.InstancedMesh>(null)
  const geos = useMemo(() => buildTreeGeometries(), [])
  const { broad, conifer } = useMemo(() => {
    const r = rng(42)
    const broad: { m: THREE.Matrix4; c: THREE.Color }[] = []
    const conifer: { m: THREE.Matrix4; c: THREE.Color }[] = []
    for (let i = 0; i < 900; i++) {
      const t = r() * Math.PI * 2
      const s = r() < 0.4 ? 1.0 + r() * 0.12 : 1.15 + r() * 2.6
      const p = ellipsePoint(150 * s + 22, 142 * s + 22, t, 0)
      const sc = 0.75 + r() * 0.8
      const item = {
        m: matrix(p, r() * Math.PI * 2, [sc, sc * (0.85 + r() * 0.35), sc]),
        c: new THREE.Color().setHSL(0.25 + r() * 0.07, 0.25, 0.72 + r() * 0.35),
      }
      ;(r() < 0.72 ? broad : conifer).push(item)
    }
    return { broad, conifer }
  }, [])
  useInstances(broadRef, broad)
  useInstances(conRef, conifer)
  return (
    <group>
      <instancedMesh ref={broadRef} args={[geos.broad, undefined, broad.length]} castShadow receiveShadow raycast={noRaycast}>
        <meshStandardMaterial vertexColors roughness={0.9} flatShading />
      </instancedMesh>
      <instancedMesh ref={conRef} args={[geos.conifer, undefined, conifer.length]} castShadow receiveShadow raycast={noRaycast}>
        <meshStandardMaterial vertexColors roughness={0.9} flatShading />
      </instancedMesh>
    </group>
  )
}

const CAR_COLORS = ['#e5e7eb', '#f8fafc', '#111827', '#6b7280', '#9ca3af', '#991b1b', '#1e3a8a', '#b45309', '#e5e7eb', '#374151']

/** Cars parked in rows on the plaza, clear of the entrances and floodlight towers. */
export function ParkedCars() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const geo = useMemo(() => buildCarGeometry(), [])
  const cars = useMemo(() => {
    const r = rng(11)
    const out: { m: THREE.Matrix4; c: THREE.Color }[] = []
    for (const [A, B] of [
      [126, 118],
      [134, 126],
    ]) {
      for (let deg = 0; deg < 360; deg += 1.25) {
        const nearEntrance = [0, 90, 180, 270, 360].some((e) => Math.abs(deg - e) < 9)
        const nearTower = TOWER_ANGLES.some((e) => Math.abs(deg - e) < 5)
        if (nearEntrance || nearTower || r() < 0.28) continue
        const t = deg * THREE.MathUtils.DEG2RAD
        const p = ellipsePoint(A, B, t, 0)
        const yaw = Math.atan2(p[0], p[2]) + (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.08
        out.push({ m: matrix(p, yaw), c: new THREE.Color(CAR_COLORS[Math.floor(r() * CAR_COLORS.length)]) })
      }
    }
    return out
  }, [])
  useInstances(ref, cars)
  return (
    <instancedMesh ref={ref} args={[geo, undefined, cars.length]} castShadow receiveShadow raycast={noRaycast}>
      <meshStandardMaterial vertexColors roughness={0.35} metalness={0.3} />
    </instancedMesh>
  )
}

export function StreetLamps({ theme }: { theme: SceneTheme }) {
  const poles = useRef<THREE.InstancedMesh>(null)
  const lamps = useRef<THREE.InstancedMesh>(null)
  const { poleItems, lampItems } = useMemo(() => {
    const poleItems: { m: THREE.Matrix4 }[] = []
    const lampItems: { m: THREE.Matrix4 }[] = []
    for (let deg = 0; deg < 360; deg += 6) {
      const t = deg * THREE.MathUtils.DEG2RAD
      for (const [A, B] of [
        [147, 139],
        [165, 157],
      ]) {
        const p = ellipsePoint(A, B, t, 0)
        poleItems.push({ m: matrix([p[0], 4.5, p[2]]) })
        lampItems.push({ m: matrix([p[0], 9.1, p[2]]) })
      }
    }
    return { poleItems, lampItems }
  }, [])
  useInstances(poles, poleItems)
  useInstances(lamps, lampItems)
  return (
    <group>
      <instancedMesh ref={poles} args={[undefined, undefined, poleItems.length]} raycast={noRaycast}>
        <cylinderGeometry args={[0.12, 0.18, 9, 6]} />
        <meshStandardMaterial color="#4b5563" metalness={0.5} roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={lamps} args={[undefined, undefined, lampItems.length]} raycast={noRaycast}>
        <sphereGeometry args={[0.45, 10, 8]} />
        <meshStandardMaterial color="#fff1d6" emissive="#ffd59a" emissiveIntensity={theme.street} />
      </instancedMesh>
    </group>
  )
}

/** Low-poly city blocks on the horizon; windows light up at night. */
export function City({ theme }: { theme: SceneTheme }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const tex = useMemo(() => makeWindowTextures(), [])
  const items = useMemo(() => {
    const r = rng(5)
    const out: { m: THREE.Matrix4; c: THREE.Color }[] = []
    for (let i = 0; i < 220; i++) {
      const t = r() * Math.PI * 2
      const d = 560 + r() * 650
      const h = 14 + Math.pow(r(), 2) * 110
      const w = 18 + r() * 30
      out.push({
        m: matrix([Math.sin(t) * d, h / 2, -Math.cos(t) * d], r() * Math.PI, [w, h, 16 + r() * 26]),
        c: new THREE.Color().setHSL(0.6, 0.05, 0.7 + r() * 0.3),
      })
    }
    return out
  }, [])
  useInstances(ref, items)
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} receiveShadow raycast={noRaycast}>
      <boxGeometry />
      <meshStandardMaterial
        map={tex.map}
        emissiveMap={tex.emissiveMap}
        emissive="#ffffff"
        emissiveIntensity={theme.windows}
        roughness={0.8}
      />
    </instancedMesh>
  )
}

export function Floodlights({ theme }: { theme: SceneTheme }) {
  return (
    <group>
      {TOWER_ANGLES.map((deg) => {
        const p = ellipsePoint(...TOWER_RADII, deg * THREE.MathUtils.DEG2RAD, 0)
        const face = Math.atan2(-p[0], -p[2])
        return (
          <group key={deg} position={p} rotation-y={face}>
            <mesh position-y={TOWER_HEIGHT / 2} castShadow raycast={noRaycast}>
              <cylinderGeometry args={[0.5, 1.3, TOWER_HEIGHT, 10]} />
              <meshStandardMaterial color="#9aa1aa" metalness={0.6} roughness={0.4} />
            </mesh>
            <group position={[0, TOWER_HEIGHT, 1]} rotation-x={0.45}>
              <mesh castShadow raycast={noRaycast}>
                <boxGeometry args={[14, 8, 1]} />
                <meshStandardMaterial color="#2b313b" metalness={0.4} roughness={0.5} />
              </mesh>
              {[-2.6, 0, 2.6].flatMap((y) =>
                [-5.2, -2.6, 0, 2.6, 5.2].map((x) => (
                  <mesh key={`${x}${y}`} position={[x, y, 0.55]} raycast={noRaycast}>
                    <planeGeometry args={[2.2, 2.2]} />
                    <meshStandardMaterial color="#fffdf2" emissive="#fff4cf" emissiveIntensity={theme.floodPanel} />
                  </mesh>
                )),
              )}
            </group>
          </group>
        )
      })}
    </group>
  )
}
