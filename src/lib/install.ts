// "Add to home screen" support. Android Chrome fires beforeinstallprompt when the app can be installed;
// we keep it so the login screen can show an Install button.
import { useSyncExternalStore } from 'react'

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: PromptEvent | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function setupInstall() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as PromptEvent; emit() })
  window.addEventListener('appinstalled', () => { deferred = null; emit() })
  // The demo artifact is a single file with no server, so it has no service worker.
  if ('serviceWorker' in navigator && import.meta.env.PROD && import.meta.env.MODE !== 'demo') {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
  }
}

export const isInstalled = () => typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches

export function useInstallPrompt() {
  const available = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => deferred !== null, () => false)
  const install = async () => {
    if (!deferred) return
    await deferred.prompt()
    await deferred.userChoice
    deferred = null; emit()
  }
  return { available, install }
}
