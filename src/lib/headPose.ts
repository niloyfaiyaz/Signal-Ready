export interface PoseReading {
  /** Degrees. Sign convention is library-defined and resolved by calibration, not assumed. */
  yaw: number
  pitch: number
  /** Independent landmark proxy: nose x offset from the cheek midpoint, as a fraction of face width. */
  noseOffset: number
}

export const radToDeg = (r: number) => (r * 180) / Math.PI

/** Smallest signed difference of two angles in degrees, in [-180, 180). */
export const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180

/** Euler angles (degrees, YXZ order) from a column-major 4x4 transform. */
export function matrixToEuler(m: number[]): { yaw: number; pitch: number; roll: number } {
  const r = (row: number, col: number) => m[col * 4 + row]
  const yaw = Math.atan2(r(0, 2), r(2, 2))
  const pitch = Math.asin(Math.max(-1, Math.min(1, -r(1, 2))))
  const roll = Math.atan2(r(1, 0), r(1, 1))
  return { yaw: radToDeg(yaw), pitch: radToDeg(pitch), roll: radToDeg(roll) }
}

interface Pt {
  x: number
}

/** Landmarks: 1 = nose tip, 234 / 454 = face-edge points at ear level. Raw (unmirrored) camera frame. */
export function noseOffsetFromLandmarks(lm: Pt[]): number {
  const nose = lm[1]
  const a = lm[234]
  const b = lm[454]
  if (!nose || !a || !b) return 0
  const width = Math.abs(b.x - a.x)
  return width < 1e-6 ? 0 : (nose.x - (a.x + b.x) / 2) / width
}
