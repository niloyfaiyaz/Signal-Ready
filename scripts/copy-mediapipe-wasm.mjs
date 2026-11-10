// Copies the MediaPipe WASM runtime into public/ so it is served from our own origin (no CDN, works offline).
import { cpSync, mkdirSync, existsSync } from 'node:fs'

const src = 'node_modules/@mediapipe/tasks-vision/wasm'
const dest = 'public/mediapipe/wasm'
if (!existsSync(src)) {
  console.error('MediaPipe not installed. Run `npm install`.')
  process.exit(1)
}
mkdirSync(dest, { recursive: true })
cpSync(src, dest, { recursive: true })
