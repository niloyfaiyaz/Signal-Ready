import { matrixToEuler, noseOffsetFromLandmarks, type PoseReading } from './headPose'

export interface PoseEstimator {
  /** 'GPU' or 'CPU' - shown as evidence of what actually ran. */
  delegate: string
  /** Returns null when no face is found in this frame. May throw on runtime failure. */
  estimate(video: HTMLVideoElement, tMs: number): PoseReading | null
  close(): void
}

/** MediaPipe Face Landmarker, fully local: WASM and model are served from this origin. */
export async function createMediaPipeEstimator(): Promise<PoseEstimator> {
  const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision')
  const base = import.meta.env.BASE_URL
  const fileset = await FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`)
  const make = (delegate: 'GPU' | 'CPU') =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${base}models/face_landmarker.task`, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFacialTransformationMatrixes: true,
    })

  let delegate = 'GPU'
  let landmarker: Awaited<ReturnType<typeof make>>
  try {
    landmarker = await make('GPU')
  } catch {
    delegate = 'CPU'
    landmarker = await make('CPU')
  }

  let lastTs = -1
  return {
    delegate,
    estimate(video, tMs) {
      const ts = Math.max(Math.round(tMs), lastTs + 1) // MediaPipe needs strictly increasing timestamps
      lastTs = ts
      const res = landmarker.detectForVideo(video, ts)
      const matrix = res.facialTransformationMatrixes?.[0]
      if (!matrix || !res.faceLandmarks?.[0]) return null
      const { yaw, pitch } = matrixToEuler(matrix.data)
      return { yaw, pitch, noseOffset: noseOffsetFromLandmarks(res.faceLandmarks[0]) }
    },
    close() {
      landmarker.close()
    },
  }
}
