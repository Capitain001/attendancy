'use client'

import { useState, useTransition } from 'react'
import {
  getFcmTestStatusAction,
  sendTestFcmAction,
  type FcmTestStatus,
} from './actions'

type ResourceChoice = 'SCHEDULE' | 'ATTENDANCE'

type LogEntry = {
  at: string
  resourceType: ResourceChoice
  success: boolean
  detail: string
}

const DELAY_OPTIONS = [0, 5, 10] as const

export function FcmTestClient({ initialStatus }: { initialStatus: FcmTestStatus }) {
  const [status, setStatus] = useState<FcmTestStatus>(initialStatus)
  const [resourceType, setResourceType] = useState<ResourceChoice>('SCHEDULE')
  const [message, setMessage] = useState('Test notification FCM — cours déplacé')
  const [delaySeconds, setDelaySeconds] = useState<number>(0)
  const [countdown, setCountdown] = useState<number | null>(null)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [isPending, startTransition] = useTransition()

  const refreshStatus = () => {
    startTransition(async () => {
      const next = await getFcmTestStatusAction()
      setStatus(next)
    })
  }

  const dispatchNow = async () => {
    const res = await sendTestFcmAction({ resourceType, message })
    const entry: LogEntry = {
      at: new Date().toLocaleTimeString('fr-FR'),
      resourceType,
      success: res.success,
      detail: res.success ? 'Envoyée' : res.error,
    }
    setLogs((prev) => [entry, ...prev].slice(0, 15))
    const next = await getFcmTestStatusAction()
    setStatus(next)
  }

  const handleSend = () => {
    if (delaySeconds <= 0) {
      startTransition(async () => {
        await dispatchNow()
      })
      return
    }

    setCountdown(delaySeconds)
    let remaining = delaySeconds
    const timer = window.setInterval(() => {
      remaining -= 1
      if (remaining > 0) {
        setCountdown(remaining)
        return
      }
      window.clearInterval(timer)
      setCountdown(null)
      startTransition(async () => {
        await dispatchNow()
      })
    }, 1000)
  }

  if (!status.authenticated) {
    return (
      <main className="mx-auto max-w-lg p-6">
        <h1 className="text-xl font-semibold">Test notifications FCM</h1>
        <p className="mt-3 rounded border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          Connecte-toi sur le web avec le même compte enseignant que sur le téléphone ({status.error}).
        </p>
      </main>
    )
  }

  const busy = isPending || countdown !== null

  return (
    <main className="mx-auto max-w-lg space-y-6 p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Test notifications FCM</h1>
        <button
          type="button"
          onClick={refreshStatus}
          disabled={busy}
          className="rounded border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50"
        >
          Rafraîchir
        </button>
      </div>

      <section className="space-y-1.5 rounded border p-4 text-sm">
        <div>
          <span className="text-muted-foreground">Compte : </span>
          <span className="font-medium">{status.email ?? status.userId}</span>
        </div>
        <div>
          <span className="text-muted-foreground">FIREBASE_SERVICE_ACCOUNT_JSON : </span>
          <span className={status.fcmConfigured ? 'font-medium text-green-600' : 'font-medium text-destructive'}>
            {status.fcmConfigured ? 'Configuré' : 'Absent'}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Tokens TEACHER actifs : </span>
          <span className={status.teacherTokenCount > 0 ? 'font-medium text-green-600' : 'font-medium text-amber-600'}>
            {status.teacherTokenCount}
          </span>
        </div>
      </section>

      <section className="space-y-4 rounded border p-4">
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">Type (route au toucher)</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setResourceType('SCHEDULE')
                setMessage('Test notification FCM — cours déplacé')
              }}
              className={`flex-1 rounded border px-3 py-2 text-sm ${
                resourceType === 'SCHEDULE' ? 'border-primary bg-primary/10 font-medium' : ''
              }`}
            >
              SCHEDULE → /notifications
            </button>
            <button
              type="button"
              onClick={() => {
                setResourceType('ATTENDANCE')
                setMessage('Test notification FCM — présence')
              }}
              className={`flex-1 rounded border px-3 py-2 text-sm ${
                resourceType === 'ATTENDANCE' ? 'border-primary bg-primary/10 font-medium' : ''
              }`}
            >
              ATTENDANCE → /session
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="fcm-message" className="block text-sm font-medium">
            Message
          </label>
          <input
            id="fcm-message"
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded border bg-background px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-medium">Délai avant envoi</label>
          <div className="flex gap-2">
            {DELAY_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setDelaySeconds(sec)}
                className={`rounded border px-3 py-1.5 text-sm ${
                  delaySeconds === sec ? 'border-primary bg-primary/10 font-medium' : ''
                }`}
              >
                {sec === 0 ? 'Immédiat' : `${sec}s`}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleSend}
          disabled={busy || !message.trim()}
          className="w-full rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {countdown !== null
            ? `Envoi dans ${countdown}s…`
            : isPending
              ? 'Envoi en cours…'
              : 'Envoyer la notification FCM'}
        </button>
      </section>

      {logs.length > 0 && (
        <section className="space-y-2 rounded border p-4">
          <h2 className="text-sm font-medium">Historique des envois</h2>
          <ul className="space-y-1.5 text-xs">
            {logs.map((entry, idx) => (
              <li key={`${entry.at}-${idx}`} className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {entry.at} · {entry.resourceType}
                </span>
                <span className={entry.success ? 'text-green-600' : 'text-destructive'}>
                  {entry.detail}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
