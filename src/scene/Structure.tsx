// Concrete tiers, aisles, facade, LED ribbon, roof — all generated from tier data.
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { ellipsePoint, tierDepth } from '../data/layout'
import type { VenueConfig } from '../data/types'
import {
  buildAisles,
  buildFacadeGlass,
  buildLedRibbon,
  buildRoof,
  buildRoofLights,
  buildTierStructure,
  makeLedTexture,
  roofDims,
} from './geometry'
import { useSurfaceMaterial } from './materials'
import type { Quality } from './quality'
import type { SceneTheme } from './theme'

const noRaycast = () => null

export function Structure({ venue, theme, quality }: { venue: VenueConfig; theme: SceneTheme; quality: Quality }) {
  const concrete = useSurfaceMaterial('concrete', { tile: 3.2, colorStrength: 0.9, normalStrength: 0.9 }, { vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, envMapIntensity: 0.4 }, quality)
  const aisleMat = useSurfaceMaterial('concrete', { tile: 2.4, colorStrength: 0.7, normalStrength: 0.6 }, { vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }, quality)
  const roofMat = useSurfaceMaterial('metal', { tile: 5, colorStrength: 0.45, normalStrength: 1, roughStrength: 0.6 }, { vertexColors: true, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide }, quality)
  const tiers = useMemo(
    () =>
      venue.tiers.map((t, i) => {
        // aisles sit on block boundaries
        const edges = [...new Set(venue.blocks.filter((b) => b.tierId === t.id).map((b) => b.startDeg))]
        return {
          id: t.id,
          geo: buildTierStructure(t, i > 0),
          aisles: buildAisles(t, edges, venue.aisleDeg * 0.7),
        }
      }),
    [venue],
  )
  const outer = venue.tiers[venue.tiers.length - 1]
  const roof = useMemo(() => buildRoof(outer), [outer])
  const roofLights = useMemo(() => buildRoofLights(outer), [outer])
  const glass = useMemo(() => buildFacadeGlass(outer), [outer])
  const ribbon = useMemo(() => buildLedRibbon(outer), [outer])
  const ledTex = useMemo(() => makeLedTexture(64), [])

  return (
    <group>
      {tiers.map((t) => (
        <group key={t.id}>
          <mesh geometry={t.geo} material={concrete} castShadow receiveShadow raycast={noRaycast} />
          <mesh geometry={t.aisles} material={aisleMat} receiveShadow raycast={noRaycast} />
        </group>
      ))}
      <mesh geometry={ribbon} raycast={noRaycast}>
        <meshStandardMaterial map={ledTex} emissiveMap={ledTex} emissive="#ffffff" emissiveIntensity={theme.led} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={glass} raycast={noRaycast}>
        <meshStandardMaterial
          color="#1f2a38"
          emissive="#ffcf8a"
          emissiveIntensity={theme.glass}
          metalness={0.6}
          roughness={0.15}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh geometry={roof} material={roofMat} castShadow receiveShadow raycast={noRaycast} />
      <mesh geometry={roofLights} raycast={noRaycast}>
        <meshStandardMaterial color="#fffaf0" emissive="#fff3d6" emissiveIntensity={theme.floodPanel * 0.6} side={THREE.DoubleSide} />
      </mesh>
      <FacadeFins venue={venue} quality={quality} />
      <RoofTrusses venue={venue} />
    </group>
  )
}

/** Vertical white fins wrapping the outer facade. */
function FacadeFins({ venue, quality }: { venue: VenueConfig; quality: Quality }) {
  const finMat = useSurfaceMaterial('concrete', { tile: 2, colorStrength: 0.35, normalStrength: 0.5 }, { color: '#eceef1', roughness: 0.45, metalness: 0.15 }, quality)
  const ref = useRef<THREE.InstancedMesh>(null!)
  const tier = venue.tiers[venue.tiers.length - 1]
  const r = roofDims(tier)
  const height = r.yOuter + 0.4
  const COUNT = 220
  useLayoutEffect(() => {
    const o = new THREE.Object3D()
    const d = tierDepth(tier) + 1.2
    for (let i = 0; i < COUNT; i++) {
      const p = ellipsePoint(tier.innerA + d, tier.innerB + d, (i / COUNT) * Math.PI * 2, height / 2)
      o.position.set(...p)
      o.rotation.set(0, Math.atan2(p[0], p[2]), 0)
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
    }
    ref.current.instanceMatrix.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [tier, height])
  return (
    // the material is attached, not passed in args, so a quality change swaps it without rebuilding the instances
    <instancedMesh ref={ref} args={[undefined, undefined, COUNT]} castShadow receiveShadow raycast={noRaycast}>
      <boxGeometry args={[0.45, height, 1.6]} />
      <primitive object={finMat} attach="material" />
    </instancedMesh>
  )
}

/** Radial steel trusses on top of the roof. */
function RoofTrusses({ venue }: { venue: VenueConfig }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const tier = venue.tiers[venue.tiers.length - 1]
  const r = roofDims(tier)
  const COUNT = 96
  const length = Math.hypot(r.outer - r.inner, r.yInner - r.yOuter)
  useLayoutEffect(() => {
    const o = new THREE.Object3D()
    const outerP = new THREE.Vector3()
    const innerP = new THREE.Vector3()
    for (let i = 0; i < COUNT; i++) {
      const t = (i / COUNT) * Math.PI * 2
      outerP.set(...ellipsePoint(tier.innerA + r.outer, tier.innerB + r.outer, t, r.yOuter + 0.45))
      innerP.set(...ellipsePoint(tier.innerA + r.inner, tier.innerB + r.inner, t, r.yInner + 0.45))
      o.position.copy(outerP).add(innerP).multiplyScalar(0.5)
      o.lookAt(innerP)
      o.updateMatrix()
      ref.current.setMatrixAt(i, o.matrix)
    }
    ref.current.instanceMatrix.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [tier, r.outer, r.inner, r.yOuter, r.yInner])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, COUNT]} castShadow raycast={noRaycast}>
      <boxGeometry args={[0.35, 0.8, length]} />
      <meshStandardMaterial color="#8b929c" metalness={0.7} roughness={0.35} />
    </instancedMesh>
  )
}

