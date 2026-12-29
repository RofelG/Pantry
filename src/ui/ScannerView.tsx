import { Flashlight, FlashlightOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cameraMessage, getDetector } from '../lib/scanner.ts'
import '../stock.css'

const REPEAT = 2500

/** Camera preview that reports barcodes. The camera is off whenever this is not on screen. */
export function ScannerView({ onCode, paused }: { onCode: (code: string) => void; paused?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const latest = useRef({ onCode, paused })
  const seen = useRef({ code: '', at: 0 })
  const [visible, setVisible] = useState(!document.hidden)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [track, setTrack] = useState<MediaStreamTrack | null>(null)
  const [torch, setTorch] = useState(false)

  useEffect(() => {
    // Coming back from a form, the same package is probably still in view.
    if (latest.current.paused && !paused) seen.current.at = Date.now()
    latest.current = { onCode, paused }
  })
  useEffect(() => {
    const change = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])

  useEffect(() => {
    if (!visible) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let stream: MediaStream | undefined
    const start = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError('The camera only works on a secure (https) address. You can still type the number below.')
        return
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      if (stopped) return stream.getTracks().forEach((t) => t.stop())
      const el = video.current!
      el.srcObject = stream
      await el.play()
      const [first] = stream.getVideoTracks()
      if ((first.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTrack(first)
      setError('')
      const detector = await getDetector().catch(() => null)
      if (!detector) return setError('The barcode reader could not be loaded. Check your connection, or type the number below.')
      const tick = async () => {
        if (stopped) return
        const began = performance.now()
        if (!latest.current.paused && el.readyState >= 2) {
          const code = (await detector.detect(el).catch(() => []))[0]?.rawValue
          if (code && !stopped && !latest.current.paused) {
            const repeat = code === seen.current.code && Date.now() - seen.current.at < REPEAT
            seen.current = { code, at: Date.now() }
            if (!repeat) {
              navigator.vibrate?.(60)
              latest.current.onCode(code)
            }
          }
        }
        if (!stopped) timer = setTimeout(tick, Math.max(0, 125 - (performance.now() - began)))
      }
      void tick()
    }
    start().catch((e) => { if (!stopped) setError(cameraMessage(e)) })
    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      setTrack(null)
      setTorch(false)
    }
  }, [visible, attempt])

  const toggleTorch = () => track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).then(() => setTorch(!torch), () => setTrack(null))

  return <div className="scanner">
    <video ref={video} playsInline muted autoPlay hidden={!!error} />
    {error
      ? <div className="scanner-error" role="alert"><p>{error}</p><button type="button" className="btn small" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try the camera again</button></div>
      : <i className="scanner-aim" aria-hidden />}
    {track && !error && <button type="button" className="icon-btn scanner-torch" aria-label={torch ? 'Torch off' : 'Torch on'} aria-pressed={torch} onClick={toggleTorch}>{torch ? <FlashlightOff /> : <Flashlight />}</button>}
  </div>
}
