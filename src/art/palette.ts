/**
 * The Elysium master palette, derived from the reference art: deep indigo
 * space, violet/lavender nebulae, neon cyan + hot pink accents, with warm
 * orange used sparingly as a contrast pop. Every scene draws from these ramps
 * so the whole game reads as one world.
 */
export const C = {
  void: '#07060f',
  ink: '#0d0b1e',
  white: '#f4eeff',
  pink: '#ff5fb4',
  pinkHi: '#ffb8e2',
  cyan: '#5ee8f0',
  cyanHi: '#c8fcff',
  red: '#ff4a5a',
  amber: '#ffc46a',
} as const;

/** Ramps are ordered dark → light. */
export const R = {
  space: ['#07060f', '#0d0b1e', '#151233', '#1f1a4a', '#2c2766', '#3d3a8a'],
  nebula: ['#151233', '#251d55', '#3a2a78', '#5a3f9e', '#8a6cc8', '#b8a0ea', '#e4d8ff'],
  nebulaPink: ['#1a1030', '#3a1a50', '#62286e', '#963a8a', '#c85aa8', '#f08ccc', '#ffd0ec'],
  slate: ['#1a1d3a', '#2a3566', '#45528f', '#6c7cc0', '#9aa8e0', '#d0d8ff'],
  violet: ['#1a1030', '#2e1a52', '#4a2f7e', '#6a3fa0', '#8c5cc8', '#b48ae6'],
  pink: ['#3a1030', '#6e1e52', '#a8326e', '#e0479e', '#ff7ac8', '#ffc0e8'],
  cyan: ['#0e2033', '#163a5a', '#1f6a8a', '#36a8c8', '#5ee8f0', '#b8fbff'],
  warm: ['#2a1010', '#6a2a1a', '#b0502a', '#ff8a3a', '#ffc46a', '#fff0c0'],
  terra: ['#0c1a3a', '#15306a', '#2a5aa0', '#3a8ac8', '#7ac8e8', '#d8f4ff'],
  land: ['#12302e', '#1e5040', '#3a7a50', '#7aa860', '#c8d890'],
  frog: ['#0a1c1e', '#12322e', '#1e5a4a', '#2f8a5e', '#5ec87a', '#a8f0a0', '#e4ffd0'],
  rust: ['#1e0f12', '#3a1e1a', '#6e3424', '#a85a34', '#d8904a', '#f8c890'],
  ice: ['#1a2448', '#3a5080', '#6a8ab8', '#a8c8e8', '#e0f0ff', '#ffffff'],
  gas: ['#2a1420', '#5a2a30', '#9a5038', '#d08848', '#e8b878', '#f8e0b0'],
  alert: ['#1e0610', '#3a0a1a', '#5a0f26', '#a01832', '#e02a44', '#ff6a7a'],
  salt: ['#3a3640', '#6a6470', '#9a94a0', '#c8c0c8', '#ece6ea', '#ffffff'],
  ash: ['#0e0a10', '#1e1418', '#3a2228', '#5a3034', '#8a4038', '#c86a40'],
  /** The station reference: navy space, blue-violet clouds, lavender rims. */
  deep: ['#0b0f22', '#141a38', '#1f2650', '#2e3470', '#4a4a8e', '#6a5aa8', '#8e74c0', '#b896d8', '#e0ccf2'],
  haze: ['#2a1810', '#5a3418', '#9a6028', '#d0943a', '#f0c070', '#fff0c8'],
} as const;

/**
 * The ELYSIUM reference palette (moon-jelly card): Phthalo Blue, Atlantis,
 * Periwinkle, Verbena and Phlox, with turquoise glow and vibrant pink as the
 * bioluminescent accents. Every HD scene and character pulls from here, so a
 * new reference can retune the whole game in one place.
 */
export const P = {
  phthalo: '#0e155e',
  atlantis: '#206abc',
  periwinkle: '#7997e6',
  verbena: '#b37ad4',
  phlox: '#caa9f3',
  abyss: '#04061c',
  night: '#080c34',
  turq: '#3fe0d0',
  turqHi: '#b4fff4',
  cyan: '#5ee8f0',
  pink: '#ff5fb4',
  pinkHi: '#ffb4e4',
  mist: '#e6ddff',
} as const;

/** Ramps built from the reference palette (dark → light). */
export const RP = {
  /** Navy into blue into periwinkle: architecture, hulls, cloth. */
  deep: ['#03041a', '#060a2a', '#0a0f42', '#0e155e', '#16287e', '#1d48a0', '#206abc', '#4a80d4', '#7997e6', '#a6b6f0', '#d8e0fc'],
  /** Purples: robes, nebula cloud, shadows on skin. */
  bloom: ['#0c0626', '#1a0c44', '#2c1464', '#462484', '#6a3aa8', '#8f58c4', '#b37ad4', '#caa9f3', '#ece0ff'],
  /** Turquoise bioluminescence. */
  glow: ['#03202e', '#063a4a', '#0c5c6c', '#148a96', '#22b8bc', '#3fe0d0', '#8ff6e8', '#e0fff8'],
  /** Vibrant pink bioluminescence. */
  pink: ['#2a0630', '#4e0c52', '#7c1874', '#b02a96', '#e04ab4', '#ff7ad0', '#ffb4e4', '#fff0fa'],
  /** Haze: the colour distant things fade into. */
  haze: ['#0e155e', '#2a3c8e', '#4c64b8', '#7997e6', '#a8b4ee', '#caa9f3'],
  /** Metals in this light: blue-violet steel. */
  steel: ['#05061a', '#0c0f2e', '#161c48', '#222c62', '#34407e', '#4c5a9c', '#6c7cbc', '#98a6dc', '#cad2f6'],
} as const;

export type Ramp = readonly string[];
