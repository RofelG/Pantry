import { Flashlight, FlashlightOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cameraMessage, getDetector } from '../lib/scanner.ts'
import { readCode, type Seen } from '../lib/scanRepeat.ts'
import { readerBarcode } from '../lib/stock.ts'
import '../stock.css'

// Pausing for a moment (a lookup) keeps the camera; a form that stays open for a while releases it.
const PAUSE_RELEASE = 5_000
// Nothing in view for this long usually means the package is not coming; the camera stops to save battery.
const IDLE_RELEASE = 60_000

/** Camera preview that reports barcodes. The camera is off whenever this is not on screen. */
export function ScannerView({ onCode, paused, cancelled }: { onCode: (code: string) => void; paused?: boolean; cancelled?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const latest = useRef({ onCode, paused, cancelled })
  const seen = useRef<Seen>({ code: '', at: 0 })
  const [visible, setVisible] = useState(!document.hidden)
  const [pauseOff, setPauseOff] = useState(false)
  const [idleOff, setIdleOff] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [track, setTrack] = useState<MediaStreamTrack | null>(null)
  const [torch, setTorch] = useState(false)
  // Each accepted code bumps this, and the keyed highlight replays once.
  const [accepted, setAccepted] = useState(0)
  const running = visible && !pauseOff && !idleOff

  useEffect(() => {
    // Coming back from a form, the same package is probably still in view.
    if (latest.current.paused && !paused) seen.current.at = Date.now()
    latest.current = { onCode, paused, cancelled }
  })
  useEffect(() => {
    const change = () => {
      setVisible(!document.hidden)
      setIdleOff(false)
    }
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  useEffect(() => {
    if (!paused) {
      setPauseOff(false)
      return
    }
    const timer = setTimeout(() => setPauseOff(true), PAUSE_RELEASE)
    return () => clearTimeout(timer)
  }, [paused])

  useEffect(() => {
    if (!running) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let stream: MediaStream | undefined
    let lastFound = Date.now()
    const start = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError('The camera only works on a secure (https) address. You can still type the number below.')
        return
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 15 } } })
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
        if (latest.current.paused) lastFound = Date.now()
        else if (Date.now() - lastFound > IDLE_RELEASE) {
          setIdleOff(true)
          return
        } else if (el.readyState >= 2) {
          const hit = (await detector.detect(el).catch(() => []))[0]
          const code = hit && readerBarcode(hit.rawValue, hit.format)
          if (code) lastFound = Date.now()
          if (code && !stopped && !latest.current.paused) {
            const read = readCode(seen.current, code, Date.now(), latest.current.cancelled ?? false)
            seen.current = read.seen
            if (read.accept) {
              navigator.vibrate?.(60)
              setAccepted((n) => n + 1)
              latest.current.onCode(code)
            }
          }
        }
        if (!stopped) timer = setTimeout(tick, Math.max(0, 250 - (performance.now() - began)))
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
  }, [running, attempt])

  const toggleTorch = () => track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).then(() => setTorch(!torch), () => setTrack(null))

  return <div className="scanner">
    <video ref={video} playsInline muted autoPlay hidden={!!error || !running} />
    {accepted > 0 && <i key={accepted} className="scanner-hit" aria-hidden />}
    {error
      ? <div className="scanner-error" role="alert"><p>{error}</p><button type="button" className="btn small" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Try the camera again</button></div>
      : idleOff
        ? <div className="scanner-error"><p>The camera is off to save battery.</p><button type="button" className="btn small" onClick={() => setIdleOff(false)}>Scan again</button></div>
        : <i className="scanner-aim" aria-hidden />}
    {track && !error && <button type="button" className="icon-btn scanner-torch" aria-label={torch ? 'Torch off' : 'Torch on'} aria-pressed={torch} onClick={toggleTorch}>{torch ? <FlashlightOff /> : <Flashlight />}</button>}
  </div>
}
