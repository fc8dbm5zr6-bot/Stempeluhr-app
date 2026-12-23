import { Capacitor } from '@capacitor/core'

export const isWebApp = !Capacitor.isNativePlatform()

const UPDATE_TIMEOUT_MS = 15000

async function installLatestVersion() {
  const reg = await navigator.serviceWorker?.getRegistration()
  if (!reg) return
  await reg.update()
  const worker = reg.installing || reg.waiting
  if (!worker || worker.state === 'activated') return
  await new Promise(resolve => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated' || worker.state === 'redundant') resolve()
    })
  })
}

// Lädt erst die neue Version in den Offline-Cache und dann die Seite neu.
// Offline oder bei Fehlern wird einfach die vorhandene Version neu geladen.
export async function reloadWithUpdate() {
  try {
    await Promise.race([
      installLatestVersion(),
      new Promise(resolve => setTimeout(resolve, UPDATE_TIMEOUT_MS)),
    ])
  } catch { /* offline */ }
  window.location.reload()
}
