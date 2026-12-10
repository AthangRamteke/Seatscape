export type TimeOfDay = 'day' | 'night'

export interface SceneTheme {
  fog: string
  fogNear: number
  fogFar: number
  hemiSky: string
  hemiGround: string
  hemi: number
  key: number // main shadow-casting light
  keyColor: string
  keyPos: [number, number, number]
  spots: number // tower floodlight spotlights
  floodPanel: number // emissive strength of light fixtures
  led: number // LED boards
  glass: number // facade glazing glow
  windows: number // distant city windows
  street: number // street lamps
  env: number // environment reflections
  skyIntensity: number // brightness of the HDRI backdrop (day)
  saturation: number // colour grade, -1..1
  contrast: number // colour grade, -1..1
  bloom: number
  exposure: number
}

export const THEMES: Record<TimeOfDay, SceneTheme> = {
  day: {
    fog: '#b7c0cf', // matches the HDRI horizon
    fogNear: 450,
    fogFar: 1800,
    hemiSky: '#e4f0ff',
    hemiGround: '#4d5d3c',
    hemi: 0.25, // the HDRI now does most of the fill light
    key: 2.6,
    keyColor: '#fff1dc',
    keyPos: [128, 170, 87], // same direction as the sun in the HDRI
    spots: 0,
    floodPanel: 0.5,
    led: 1.1,
    glass: 0.08,
    windows: 0,
    street: 0.1,
    env: 0.55,
    skyIntensity: 0.85,
    saturation: 0.05,
    contrast: 0.04,
    bloom: 0.2,
    exposure: 1,
  },
  night: {
    fog: '#0b1222',
    fogNear: 380,
    fogFar: 1500,
    hemiSky: '#3a4a78',
    hemiGround: '#0c1018',
    hemi: 0.12,
    key: 2.6,
    keyColor: '#fff3df',
    keyPos: [20, 250, 40],
    spots: 0.9,
    floodPanel: 9,
    led: 2.8,
    glass: 2.4,
    windows: 1.6,
    street: 5,
    env: 0.18,
    skyIntensity: 0,
    saturation: 0.03,
    contrast: 0.04,
    bloom: 0.9,
    exposure: 1.05,
  },
}
