import { useEffect, useRef } from 'react'

export default function CameraPreview({
  stream,
  showGuide,
  onVideo,
}: {
  stream: MediaStream
  showGuide: boolean
  onVideo?: (el: HTMLVideoElement | null) => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    onVideo?.(ref.current)
    return () => onVideo?.(null)
  }, [onVideo])
  useEffect(() => {
    const el = ref.current
    if (el) el.srcObject = stream
    return () => {
      if (el) el.srcObject = null
    }
  }, [stream])
  return (
    <div className="relative overflow-hidden rounded-lg bg-black">
      <video
        ref={ref}
        data-testid="camera-preview"
        autoPlay
        muted
        playsInline
        className="aspect-[3/4] w-full -scale-x-100 object-cover sm:aspect-video"
      />
      {showGuide && (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-3/5 w-2/5 rounded-[50%] border-2 border-dashed border-white/80" />
        </div>
      )}
    </div>
  )
}
