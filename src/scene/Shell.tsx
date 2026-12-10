// The stadium "building" made in Blender (blender/build_stadium.py): terraces,
// facade, hospitality deck, roof. Loaded as a Draco-compressed GLB together with
// baked lightmaps:
//   <group>_ao.jpg  soft shadowing in corners and under seats (day and night)
//   <group>_gi.jpg  daylight bounced off the stadium (day only)
// The sun and floodlights stay live, so the lightmaps hold only what a browser
// can't compute quickly: occlusion and bounce light.
import { useGLTF } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { Component, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { createSurfaceMaterial, type SurfaceKind, type SurfaceOptions } from './materials'
import type { Quality } from './quality'
import type { TimeOfDay } from './theme'

const DRACO_PATH = '/draco/' // decoder served locally, no CDN

interface Manifest {
  version: number
  groups: Record<string, { ao: string; gi: string; giScale: number }>
}

/** How each material kind from Blender looks on the website. */
interface Look {
  surface: SurfaceKind | null // triplanar texture, or null for a plain material
  opts?: SurfaceOptions
  params: THREE.MeshStandardMaterialParameters
}

const LOOKS: Record<string, Look> = {
  tread: { surface: 'concrete', opts: { tile: 3.2, colorStrength: 0.9, normalStrength: 0.9 }, params: { color: '#9fa2a7', roughness: 0.92 } },
  riser: { surface: 'concrete', opts: { tile: 3.2, colorStrength: 0.9, normalStrength: 0.9 }, params: { color: '#6f737a', roughness: 0.92 } },
  wall: { surface: 'concrete', opts: { tile: 3.2, colorStrength: 0.8, normalStrength: 0.8 }, params: { color: '#d9d7d1', roughness: 0.9 } },
  deck: { surface: 'concrete', opts: { tile: 3, colorStrength: 0.9, normalStrength: 0.7 }, params: { color: '#8f9196', roughness: 0.9 } },
  soffit: { surface: 'concrete', opts: { tile: 3, colorStrength: 0.6, normalStrength: 0.5 }, params: { color: '#5a5e66', roughness: 0.95 } },
  facade: { surface: 'concrete', opts: { tile: 3, colorStrength: 0.5, normalStrength: 0.5 }, params: { color: '#3b4049', roughness: 0.8 } },
  fin: { surface: 'concrete', opts: { tile: 2, colorStrength: 0.35, normalStrength: 0.5 }, params: { color: '#eceef1', roughness: 0.45, metalness: 0.15 } },
  fascia: { surface: null, params: { color: '#2a2f38', roughness: 0.7 } },
  roof_top: { surface: 'metal', opts: { tile: 5, colorStrength: 0.45, normalStrength: 1, roughStrength: 0.6 }, params: { color: '#eef0f2', roughness: 0.55, metalness: 0.25 } },
  roof_under: { surface: 'metal', opts: { tile: 4, colorStrength: 0.4, normalStrength: 0.8, roughStrength: 0.6 }, params: { color: '#c3c7cd', roughness: 0.6, metalness: 0.2 } },
  roof_edge: { surface: null, params: { color: '#2a3140', roughness: 0.5, metalness: 0.3 } },
  steel: { surface: 'metal', opts: { tile: 3, colorStrength: 0.35, normalStrength: 0.6, roughStrength: 0.5 }, params: { color: '#8b929c', roughness: 0.4, metalness: 0.6 } },
}

function loadMap(url: string, srgb: boolean) {
  const t = new THREE.TextureLoader().load(url)
  t.flipY = false // glTF UV convention
  t.channel = 0 // the GLB's only UV set is the lightmap UV
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return t
}

interface Props {
  url: string
  quality: Quality
  timeOfDay: TimeOfDay
}

function ShellModel({ url, quality, timeOfDay }: Props) {
  const base = url.slice(0, url.lastIndexOf('/') + 1)
  const gltf = useGLTF(url, DRACO_PATH)
  const invalidate = useThree((s) => s.invalidate)
  const gl = useThree((s) => s.gl)
  const [manifest, setManifest] = useState<Manifest | null>(null)

  useEffect(() => {
    let alive = true
    fetch(base + 'shell.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`shell.json ${r.status}`))))
      .then((m: Manifest) => alive && setManifest(m))
      .catch((e) => console.warn('Shell lightmaps unavailable:', e))
    return () => {
      alive = false
    }
  }, [base])

  const maps = useMemo(() => {
    if (!manifest) return null
    const out: Record<string, { ao: THREE.Texture; gi: THREE.Texture; giScale: number }> = {}
    for (const [g, m] of Object.entries(manifest.groups)) {
      out[g] = { ao: loadMap(base + m.ao, false), gi: loadMap(base + m.gi, true), giScale: m.giScale }
    }
    return out
  }, [manifest, base])

  // one material per (group, kind): each group has its own lightmap
  const scene = useMemo(() => gltf.scene.clone(true), [gltf])
  useEffect(() => {
    const made: { dispose: () => void }[] = []
    const cache = new Map<string, THREE.Material>()
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      // "<group>.<kind>"; remembered, because this effect swaps the material and re-runs
      const srcName: string = (mesh.userData.shellMat ??= (mesh.material as THREE.Material).name)
      const [group, kind] = srcName.split('.')
      const key = srcName
      let mat = cache.get(key)
      if (!mat) {
        const look = LOOKS[kind] ?? { surface: null, params: { color: '#888888' } }
        const params: THREE.MeshStandardMaterialParameters = { ...look.params }
        const m = maps?.[group]
        if (m) {
          params.aoMap = m.ao
          // the bake is near-black between seat rows; the sun still reaches there live
          params.aoMapIntensity = 0.75
          if (timeOfDay === 'day') {
            params.lightMap = m.gi
            // Blender bakes outgoing light for a white surface; three wants irradiance
            params.lightMapIntensity = m.giScale * Math.PI
          }
        }
        if (look.surface) {
          const built = createSurfaceMaterial(look.surface, look.opts!, params, quality, invalidate)
          made.push(built)
          mat = built.mat
        } else {
          mat = new THREE.MeshStandardMaterial(params)
          made.push({ dispose: () => mat!.dispose() })
        }
        cache.set(key, mat)
      }
      mesh.material = mat
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.raycast = () => null // never blocks seat picking
    })
    // the shadow map is drawn once; redraw it now that the building exists
    gl.shadowMap.needsUpdate = true
    invalidate()
    return () => made.forEach((m) => m.dispose())
  }, [scene, maps, quality, timeOfDay, invalidate, gl])

  return <primitive object={scene} />
}

/** If the GLB is missing or fails to load, `fallback` (the code-built shell) is shown instead. */
class ShellBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: unknown) {
    console.warn('Stadium shell failed to load, using the generated one:', e)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function Shell(props: Props & { fallback: ReactNode }) {
  const { fallback, ...rest } = props
  return (
    <ShellBoundary fallback={fallback}>
      <ShellModel {...rest} />
    </ShellBoundary>
  )
}
