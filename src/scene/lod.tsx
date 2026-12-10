// Level of detail: seats and spectators far from the camera use a simple box,
// nearby blocks use the detailed models. Switching happens per block, per frame,
// without React re-renders.
import { useFrame } from '@react-three/fiber'
import { useEffect, type RefObject } from 'react'
import * as THREE from 'three'
import type { Vec3 } from '../data/layout'

const NEAR_DISTANCE = 80 // metres

interface LodMesh {
  mesh: THREE.InstancedMesh
  near: THREE.BufferGeometry
  far: THREE.BufferGeometry | null // null = hide when far
}

const registry = new Map<string, { center: THREE.Vector3; meshes: Set<LodMesh> }>()

export function useLod(
  key: string,
  center: Vec3,
  ref: RefObject<THREE.InstancedMesh | null>,
  near: THREE.BufferGeometry,
  far: THREE.BufferGeometry | null,
) {
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    let entry = registry.get(key)
    if (!entry) {
      entry = { center: new THREE.Vector3(...center), meshes: new Set() }
      registry.set(key, entry)
    }
    const item = { mesh, near, far }
    entry.meshes.add(item)
    return () => {
      entry.meshes.delete(item)
    }
  }, [key, center, ref, near, far])
}

/** Picks each block's detail level for a viewer standing at `viewer`. */
export function applyLodFrom(viewer: THREE.Vector3) {
  for (const { center, meshes } of registry.values()) {
    const isNear = viewer.distanceTo(center) < NEAR_DISTANCE
    for (const m of meshes) {
      if (m.far === null) m.mesh.visible = isNear
      else {
        const g = isNear ? m.near : m.far
        if (m.mesh.geometry !== g) m.mesh.geometry = g
      }
    }
  }
}

export function LodController() {
  useFrame(({ camera }) => applyLodFrom(camera.position))
  return null
}

/** Integrated / mobile GPUs get lighter settings. */
export function detectLowPower() {
  if (window.innerWidth < 760) return true
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    const name = ext ? String(gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
    return /Intel|Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Microsoft Basic/i.test(name)
  } catch {
    return false
  }
}
