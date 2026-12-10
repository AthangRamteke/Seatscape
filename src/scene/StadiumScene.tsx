import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { BlockLayout, SeatInfo } from '../data/layout'
import type { SeatStatus, VenueConfig } from '../data/types'
import type { CameraView, Hover, Mode } from '../state'
import { BlockHitArea, BlockSeats, type ColorMode } from './Blocks'
import { CameraRig } from './CameraRig'
import { Crowd } from './Crowd'
import { Effects } from './Effects'
import { StandLabelAnchors, StandLabelOverlay, useStandLabels } from './Labels'
import { BigScreen, Players } from './Match'
import { SeatPreview } from './SeatPreview'
import { SelectionPins } from './SelectionPins'
import { LodController } from './lod'
import type { Quality } from './quality'
import { Structure } from './Structure'
import { City, Floodlights, Ground, Lights, ParkedCars, StreetLamps, Trees } from './Surroundings'
import { THEMES, type TimeOfDay } from './theme'

interface Props {
  venue: VenueConfig
  layouts: BlockLayout[]
  statuses: Record<string, SeatStatus> | null
  selected: Set<string>
  mode: Mode
  activeBlockId: string | null
  viewSeatId: string | null
  hover: Hover
  cameraView: CameraView
  timeOfDay: TimeOfDay
  quality: Quality
  previewSeat: SeatInfo | null
  selectedSeats: SeatInfo[]
  onPreview: (seatId: string, url: string) => void
  onBlockHover: (blockId: string, over: boolean) => void
  onBlockSelect: (blockId: string) => void
  onSeatHover: (seatId: string | null) => void
  onSeatClick: (seatId: string) => void
}

export function StadiumScene(p: Props) {
  const hoveredSeatId = p.hover?.kind === 'seat' ? p.hover.seatId : null
  const hoveredBlockId = p.hover?.kind === 'block' ? p.hover.blockId : null
  const theme = THEMES[p.timeOfDay]
  const labels = useStandLabels(p.layouts)
  const lowPower = p.quality === 'standard'
  const dpr = useMemo(() => Math.min(window.devicePixelRatio, lowPower ? 1 : 1.5), [lowPower])
  return (
    <>
    <Canvas
      frameloop="demand"
      shadows="percentage"
      dpr={dpr}
      camera={{ fov: 45, near: 0.1, far: 5000, position: [560, 460, 720] }}
      gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.NoToneMapping }}
    >
      <StaticShadows version={`${p.timeOfDay}-${p.quality}`} />
      {import.meta.env.DEV && <DevHandle />}
      <LodController />
      <Lights theme={theme} timeOfDay={p.timeOfDay} lowPower={lowPower} />
      <Ground venue={p.venue} theme={theme} quality={p.quality} />
      <Trees />
      <ParkedCars />
      <StreetLamps theme={theme} />
      <City theme={theme} />
      <Floodlights theme={theme} />
      <Structure venue={p.venue} theme={theme} quality={p.quality} timeOfDay={p.timeOfDay} />
      <BigScreen venue={p.venue} theme={theme} />
      <Players />
      <StandLabelAnchors labels={labels} />
      <SelectionPins seats={p.selectedSeats} visible={p.mode !== 'seat'} />
      <SeatPreview seat={p.previewSeat} onReady={p.onPreview} />
      <Crowd
        layouts={p.layouts}
        statuses={p.statuses}
        hiddenBlockId={p.mode === 'block' ? p.activeBlockId : null}
        hiddenSeatId={p.mode === 'seat' ? p.viewSeatId : null}
      />
      {p.layouts.map((bl) => {
        const id = bl.block.id
        const isActive = id === p.activeBlockId
        let colorMode: ColorMode = 'natural'
        if (p.mode === 'block') colorMode = isActive ? 'status' : 'dim'
        return (
          <group key={id}>
            <BlockSeats
              layout={bl}
              statuses={p.statuses}
              selected={p.selected}
              colorMode={colorMode}
              hoveredSeatId={isActive ? hoveredSeatId : null}
              interactive={p.mode === 'block' && isActive}
              onSeatHover={p.onSeatHover}
              onSeatClick={p.onSeatClick}
            />
            <BlockHitArea
              layout={bl}
              hovered={hoveredBlockId === id}
              interactive={p.mode !== 'seat' && !(p.mode === 'block' && isActive)}
              onHover={p.onBlockHover}
              onSelect={p.onBlockSelect}
            />
          </group>
        )
      })}
      <CameraRig view={p.cameraView} />
      <Effects theme={theme} quality={p.quality} mode={p.mode} focus={p.cameraView.target} />
    </Canvas>
    <StandLabelOverlay labels={labels} visible={p.mode === 'overview'} />
    </>
  )
}

/** The stadium never moves, so the shadow map is drawn once (and again when the lighting changes). */
function StaticShadows({ version }: { version: string }) {
  const gl = useThree((s) => s.gl)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    // wait a couple of frames so every instanced mesh has its matrices
    const id = window.setTimeout(() => {
      gl.shadowMap.needsUpdate = true
      invalidate()
    }, 300)
    return () => window.clearTimeout(id)
  }, [gl, invalidate, version])
  return null
}

/** Dev only: exposes the renderer for profiling from the browser console. */
function DevHandle() {
  const state = useThree()
  useEffect(() => {
    ;(window as unknown as { __r3f: unknown }).__r3f = state
  }, [state])
  return null
}
