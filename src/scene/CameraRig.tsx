import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { CameraView } from '../state'

const { ACTION } = CameraControlsImpl

interface Flight {
  from: THREE.Vector3
  ctrl: THREE.Vector3 // bezier control point: lifts the path into an arc
  to: THREE.Vector3
  lookFrom: THREE.Vector3
  lookTo: THREE.Vector3 // a far point along the final view direction
  finalTarget: THREE.Vector3
  start: number // performance.now() of the first frame, -1 until then
  duration: number // seconds
}

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

/** Applies orbit limits and mouse bindings for a view mode. */
function applyLimits(c: CameraControlsImpl, view: CameraView | null) {
  const seat = view?.kind === 'seat'
  // In seat view the target sits 0.5 m in front of your eyes, so dragging
  // feels like turning your head rather than orbiting the stadium.
  c.azimuthRotateSpeed = seat ? -0.35 : 1
  c.polarRotateSpeed = seat ? -0.35 : 1
  c.minDistance = view === null ? 0 : seat ? 0.2 : 6
  c.maxDistance = view === null ? Infinity : seat ? 1 : 700
  c.minPolarAngle = view === null ? 0 : seat ? 0.3 : 0.05
  c.maxPolarAngle = view === null ? Math.PI : seat ? Math.PI - 0.3 : 1.47
  c.mouseButtons.right = seat ? ACTION.NONE : ACTION.TRUCK
  c.mouseButtons.wheel = seat ? ACTION.NONE : ACTION.DOLLY
  c.touches.two = seat ? ACTION.NONE : ACTION.TOUCH_DOLLY_TRUCK
}

/**
 * Flies the camera along a curved, eased path whenever `view` changes, like a
 * drone shot: it rises on long moves and turns its head smoothly. Grabbing the
 * view mid-flight hands control straight back to you.
 */
export function CameraRig({ view }: { view: CameraView }) {
  const ref = useRef<CameraControlsImpl>(null)
  const flight = useRef<Flight | null>(null)
  const viewRef = useRef(view)
  const firstFlight = useRef(true)
  const invalidate = useThree((s) => s.invalidate)

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const cancel = () => {
      if (!flight.current) return
      flight.current = null
      applyLimits(c, viewRef.current)
    }
    c.addEventListener('controlstart', cancel)
    return () => c.removeEventListener('controlstart', cancel)
  }, [])

  useEffect(() => {
    const c = ref.current
    if (!c) return
    viewRef.current = view
    const from = c.getPosition(new THREE.Vector3())
    const lookFrom = c.getTarget(new THREE.Vector3())
    const to = new THREE.Vector3(...view.position)
    const finalTarget = new THREE.Vector3(...view.target)
    // interpolate towards a far point on the final line of sight, so the head
    // turn is smooth even when the real target is 0.5 m away (seat view)
    const dir = finalTarget.clone().sub(to).normalize()
    const lookTo = to.clone().addScaledVector(dir, Math.max(30, to.distanceTo(finalTarget)))
    const dist = from.distanceTo(to)
    const intro = firstFlight.current
    firstFlight.current = false
    const lift = view.kind === 'seat' ? Math.min(dist * 0.12, 6) : dist * (intro ? 0.08 : 0.22)
    const ctrl = from.clone().lerp(to, 0.5)
    ctrl.y = Math.max(from.y, to.y) + lift
    const duration = intro ? 3.2 : THREE.MathUtils.clamp(0.9 + dist / 260, 0.9, 2.3)
    applyLimits(c, null) // free movement while flying
    flight.current = { from, ctrl, to, lookFrom, lookTo, finalTarget, start: -1, duration }
    invalidate() // frames are rendered on demand; kick off the flight
  }, [view, invalidate])

  const pos = useRef(new THREE.Vector3())
  const look = useRef(new THREE.Vector3())
  useFrame(() => {
    const f = flight.current
    const c = ref.current
    if (!f || !c) return
    // wall-clock time, so a slow frame rate shortens nothing and stretches nothing
    const now = performance.now()
    if (f.start < 0) f.start = now
    const t = Math.min(1, (now - f.start) / 1000 / f.duration)
    const k = easeInOut(t)
    const u = 1 - k
    // quadratic bezier: (1-k)^2 A + 2(1-k)k C + k^2 B
    pos.current
      .copy(f.from)
      .multiplyScalar(u * u)
      .addScaledVector(f.ctrl, 2 * u * k)
      .addScaledVector(f.to, k * k)
    look.current.copy(f.lookFrom).lerp(f.lookTo, k)
    if (t >= 1) {
      void c.setLookAt(f.to.x, f.to.y, f.to.z, f.finalTarget.x, f.finalTarget.y, f.finalTarget.z, false)
      flight.current = null
      applyLimits(c, viewRef.current)
    } else {
      void c.setLookAt(pos.current.x, pos.current.y, pos.current.z, look.current.x, look.current.y, look.current.z, false)
    }
    invalidate()
  })

  return <CameraControls ref={ref} makeDefault dollyToCursor smoothTime={0.25} />
}
