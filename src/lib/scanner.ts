import type { BarcodeFormat } from 'barcode-detector/ponyfill'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

const FORMATS: BarcodeFormat[] = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code', 'data_matrix', 'itf']

export interface Detector { detect(source: HTMLVideoElement): Promise<{ rawValue: string; format?: string }[]> }
interface NativeDetector {
  new (options: { formats: string[] }): Detector
  getSupportedFormats(): Promise<string[]>
}

async function create(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: NativeDetector }).BarcodeDetector
  const supported = await Native?.getSupportedFormats().catch(() => []) ?? []
  if (Native && supported.includes('ean_13')) return new Native({ formats: FORMATS.filter((f) => supported.includes(f)) })
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill')
  // The library would otherwise fetch its engine from a CDN.
  prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } })
  return new BarcodeDetector({ formats: FORMATS })
}

let detector: Promise<Detector> | undefined
export const getDetector = () => (detector ??= create().catch((e) => { detector = undefined; throw e }))

export function cameraMessage(e: unknown): string {
  const name = e instanceof Error ? e.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access was not allowed. Allow it in your browser’s site settings, or type the number below.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found. Type the number below.'
  if (name === 'NotReadableError') return 'The camera is busy in another app. Close it and try again.'
  return 'The camera could not be started. Type the number below.'
}
