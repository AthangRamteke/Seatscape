// Renders a still "view from your seat" image for the seat card — a real render of
// this scene from the seat's eye position, not a stock photo.
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import type { SeatInfo } from '../data/layout'
import { seatView } from '../state'
import { applyLodFrom } from './lod'

const W = 480
const H = 270

export function SeatPreview({ seat, onReady }: { seat: SeatInfo | null; onReady: (seatId: string, url: string) => void }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const mainCamera = useThree((s) => s.camera)

  useEffect(() => {
    if (!seat) return
    // wait for the camera flight / colour updates to settle a little
    const id = window.setTimeout(() => {
      const view = seatView(seat)
      const cam = new THREE.PerspectiveCamera(58, W / H, 0.1, 5000)
      cam.position.set(...view.position)
      cam.lookAt(...view.target)
      cam.updateMatrixWorld()

      // show the spectators of every block (the inspected block hides them)
      const hiddenCrowds: THREE.Object3D[] = []
      scene.traverse((o) => {
        if (o.name.startsWith('crowd-') && !o.visible) {
          o.visible = true
          hiddenCrowds.push(o)
        }
      })
      applyLodFrom(cam.position)

      const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, colorSpace: THREE.SRGBColorSpace })
      const prev = gl.getRenderTarget()
      gl.setRenderTarget(rt)
      gl.render(scene, cam)
      const pixels = new Uint8Array(W * H * 4)
      gl.readRenderTargetPixels(rt, 0, 0, W, H, pixels)
      gl.setRenderTarget(prev)
      rt.dispose()

      hiddenCrowds.forEach((o) => (o.visible = false))
      applyLodFrom(mainCamera.position)

      // WebGL rows are bottom-up: flip while copying into a canvas
      const canvas = document.createElement('canvas')
      canvas.width = W
      canvas.height = H
      const ctx = canvas.getContext('2d')!
      const img = ctx.createImageData(W, H)
      for (let y = 0; y < H; y++) img.data.set(pixels.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4)
      ctx.putImageData(img, 0, 0)
      onReady(seat.id, canvas.toDataURL('image/jpeg', 0.85))
    }, 250)
    return () => window.clearTimeout(id)
  }, [seat, gl, scene, mainCamera, onReady])

  return null
}
