import { useEffect, useState } from 'react'
import { Download, Smartphone } from 'lucide-react'
import { Button } from './ui'

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

export function isStandalone() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

/** Shows an "Install app" button on phones and computers that support PWA install. */
export default function InstallApp() {
  const [evt, setEvt] = useState<PromptEvent | null>(null)
  const [installed, setInstalled] = useState(isStandalone())
  const [ios, setIos] = useState(false)

  useEffect(() => {
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent))
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setEvt(e as PromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setEvt(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const install = async () => {
    if (!evt) return
    await evt.prompt()
    await evt.userChoice.catch(() => null)
    setEvt(null)
  }

  if (installed) {
    return <p className="text-xs text-emerald-300">The app is installed on this device.</p>
  }

  return (
    <div className="flex items-start gap-2">
      <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">Install app on phone or computer</p>
        {ios ? (
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            On iPhone or iPad: tap the Share icon in Safari, then pick “Add to Home Screen”. The app opens full screen from
            the home screen icon.
          </p>
        ) : evt ? (
          <>
            <p className="mt-1 text-xs text-slate-400">One tap. The app gets an icon and opens without the browser bar.</p>
            <Button size="sm" className="mt-2" onClick={() => void install()}>
              <Download className="h-3.5 w-3.5" /> Install app
            </Button>
          </>
        ) : (
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Open the browser menu and pick “Install app” or “Add to Home screen”. On a computer, look for the install icon in
            the address bar. This button appears only when the app is opened from a secure link (https) or localhost.
          </p>
        )}
      </div>
    </div>
  )
}
