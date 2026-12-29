import '@fontsource-variable/instrument-sans'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App, readTheme, setTheme } from './App.tsx'

setTheme(readTheme())

// A new release removes old files; a fresh load picks up the new ones.
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('pantry-reloaded') ?? 0)
  if (Date.now() - last < 30_000) return
  sessionStorage.setItem('pantry-reloaded', String(Date.now()))
  e.preventDefault()
  location.reload()
})

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')
