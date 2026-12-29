export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function request<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: { 'x-pantry': '1', ...(body !== undefined && !(body instanceof Blob) && { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('You are offline, or the server cannot be reached.', 0)
  }
  const text = await res.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { /* a proxy's HTML error page */ }
  if (!res.ok) {
    if (res.status === 401 && url !== '/api/login') window.dispatchEvent(new Event('signed-out'))
    throw new ApiError((data as { error?: string } | null)?.error ?? `The server answered with an error (${res.status}).`, res.status)
  }
  return data as T
}

const G = '/api/grocy'
export const grocy = {
  get: <T>(p: string) => request<T>('GET', G + p),
  post: <T>(p: string, body: unknown = {}) => request<T>('POST', G + p, body),
  put: <T>(p: string, body: unknown) => request<T>('PUT', G + p, body),
  del: (p: string) => request('DELETE', G + p),
}

export const where = (...q: string[]) => `?${q.map((x) => `query%5B%5D=${encodeURIComponent(x)}`).join('&')}`

type FileGroup = 'productpictures' | 'recipepictures' | 'equipmentmanuals'
const b64 = (s: string) => encodeURIComponent(btoa(String.fromCharCode(...new TextEncoder().encode(s))))
export const fileUrl = (group: FileGroup, name: string) => `${G}/files/${group}/${b64(name)}`
export const pictureUrl = (group: FileGroup, name: string, width: number) =>
  `${fileUrl(group, name)}?force_serve_as=picture&best_fit_width=${width}&best_fit_height=${width}`

/** Shrinks a photo on the phone, then uploads it. Re-encoding also strips GPS metadata. */
export async function uploadPicture(group: 'productpictures' | 'recipepictures', file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new ApiError('That picture could not be read. Try a JPG or PNG.', 0) })
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82))
  if (!blob) throw new ApiError('That picture could not be read.', 0)
  const name = `${crypto.randomUUID().replaceAll('-', '')}.jpg`
  await grocy.put(`/files/${group}/${b64(name)}`, blob)
  return name
}
