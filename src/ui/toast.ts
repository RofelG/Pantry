import { useSyncExternalStore } from 'react'

export interface ToastData { id: number; text: string; error?: boolean; undo?: () => void }
let current: ToastData | null = null
let timer: ReturnType<typeof setTimeout>
let next = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function toast(text: string, opts: { error?: boolean; undo?: () => void } = {}) {
  current = { id: next++, text, ...opts }
  clearTimeout(timer)
  timer = setTimeout(dismissToast, opts.undo || opts.error ? 7000 : 3000)
  emit()
}
export function dismissToast() {
  current = null
  emit()
}
export const useToast = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => current)
