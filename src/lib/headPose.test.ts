import { matrixToEuler, noseOffsetFromLandmarks, wrapDeg } from './headPose'

// Column-major 4x4 from Euler angles in YXZ order (R = Ry * Rx * Rz).
function matrix(yawDeg: number, pitchDeg: number, rollDeg: number): number[] {
  const [y, x, z] = [yawDeg, pitchDeg, rollDeg].map((d) => (d * Math.PI) / 180)
  const [cy, sy, cx, sx, cz, sz] = [Math.cos(y), Math.sin(y), Math.cos(x), Math.sin(x), Math.cos(z), Math.sin(z)]
  const r = [
    [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx],
    [cx * sz, cx * cz, -sx],
    [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx],
  ]
  const m = new Array(16).fill(0)
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) m[col * 4 + row] = r[row][col]
  m[15] = 1
  return m
}

describe('matrixToEuler', () => {
  it.each([
    [0, 0, 0],
    [30, 0, 0],
    [-45, 10, 5],
    [60, -15, 20],
  ])('round-trips yaw=%d pitch=%d roll=%d', (yaw, pitch, roll) => {
    const e = matrixToEuler(matrix(yaw, pitch, roll))
    expect(e.yaw).toBeCloseTo(yaw, 5)
    expect(e.pitch).toBeCloseTo(pitch, 5)
    expect(e.roll).toBeCloseTo(roll, 5)
  })
})

describe('wrapDeg', () => {
  it('wraps across the ±180 seam', () => {
    expect(wrapDeg(190)).toBeCloseTo(-170)
    expect(wrapDeg(-190)).toBeCloseTo(170)
    expect(wrapDeg(20)).toBeCloseTo(20)
  })
})

describe('noseOffsetFromLandmarks', () => {
  const lm = (noseX: number) => {
    const a: { x: number }[] = []
    a[1] = { x: noseX }
    a[234] = { x: 0.4 }
    a[454] = { x: 0.6 }
    return a
  }
  it('is 0 centered and positive toward image-right', () => {
    expect(noseOffsetFromLandmarks(lm(0.5))).toBeCloseTo(0)
    expect(noseOffsetFromLandmarks(lm(0.55))).toBeCloseTo(0.25)
    expect(noseOffsetFromLandmarks(lm(0.45))).toBeCloseTo(-0.25)
  })
})
