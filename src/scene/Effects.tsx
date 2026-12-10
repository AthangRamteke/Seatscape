// Post-processing, as a camera would see it:
// - soft shadowing in corners and under roofs (ambient occlusion, High only)
// - depth of field when you look at a block or sit in a seat (High only)
// - bloom for lights, filmic tone mapping, a light colour grade, vignette and film grain
import {
  Bloom,
  BrightnessContrast,
  DepthOfField,
  EffectComposer,
  HueSaturation,
  N8AO,
  Noise,
  SMAA,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import type { Vec3 } from '../data/layout'
import type { Mode } from '../state'
import type { Quality } from './quality'
import type { SceneTheme } from './theme'

interface Props {
  theme: SceneTheme
  quality: Quality
  mode: Mode
  focus: Vec3 // what the camera looks at
}

const PITCH: Vec3 = [0, 0, 0]

export function Effects({ theme, quality, mode, focus }: Props) {
  if (quality === 'standard') {
    return (
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur luminanceThreshold={1} intensity={theme.bloom} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <HueSaturation saturation={theme.saturation} />
        <BrightnessContrast contrast={theme.contrast} />
        <SMAA />
      </EffectComposer>
    )
  }
  // Block view: the block is sharp, the field and far stands go soft.
  // Seat view: the pitch is sharp, the seats right in front of you go soft.
  const dof =
    mode === 'block'
      ? { target: focus, range: 26, bokeh: 3 }
      : mode === 'seat'
        ? { target: PITCH, range: 140, bokeh: 2.2 }
        : null
  return (
    <EffectComposer multisampling={0}>
      <N8AO aoRadius={3} distanceFalloff={1.2} intensity={2.6} quality="medium" halfRes={false} />
      <>{dof && <DepthOfField target={dof.target} worldFocusRange={dof.range} bokehScale={dof.bokeh} />}</>
      <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={theme.bloom} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <HueSaturation saturation={theme.saturation} />
      <BrightnessContrast contrast={theme.contrast} />
      <Vignette offset={0.3} darkness={0.42} />
      <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.18} />
      <SMAA />
    </EffectComposer>
  )
}
