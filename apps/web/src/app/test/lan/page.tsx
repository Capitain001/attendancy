'use client'

import { useState } from 'react'
import { ArrowLeft, Plus, Radio, RefreshCw, Search, UsersRound, X } from 'lucide-react'

type Room = {
  id: string
  name: string
  people: number
  activity: 'En activité' | 'Disponible' | 'Peu actif'
}

const ROOMS: Room[] = [
  { id: 'general', name: 'Général', people: 8, activity: 'En activité' },
  { id: 'terminal', name: 'Terminale S2', people: 3, activity: 'En activité' },
  { id: 'project', name: 'Groupe Projet', people: 5, activity: 'Disponible' },
  { id: 'lab', name: 'Salle informatique', people: 2, activity: 'Peu actif' },
]

export default function LanTestPage() {
  const [selected, setSelected] = useState(ROOMS[0])
  const [scanning, setScanning] = useState(true)
  const [joined, setJoined] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)

  return (
    <main className="flex min-h-screen flex-col bg-background text-foreground">
      <style jsx>{`
        @keyframes lan-wave {
          0% { transform: scale(.78); opacity: .55; }
          100% { transform: scale(1.48); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .lan-wave { animation: none !important; }
        }
      `}</style>

      <header className="flex h-16 shrink-0 items-center border-b border-border px-3 md:px-6">
        <button
          type="button"
          aria-label="Retour"
          className="grid size-10 place-items-center rounded-full text-foreground/70 transition-colors hover:bg-fill-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-foreground/45">Réseau local</p>
          <h1 className="text-base font-semibold md:text-lg">Salons proches</h1>
        </div>
        <button
          type="button"
          aria-label="Afficher les appareils proches"
          aria-pressed={detailsOpen}
          onClick={() => setDetailsOpen((value) => !value)}
          className="grid size-10 place-items-center rounded-full text-foreground/70 transition-colors hover:bg-fill-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <UsersRound className="size-5" aria-hidden />
        </button>
      </header>

      <section aria-label="Recherche locale" className="flex items-center justify-center gap-2 px-4 py-3 text-xs text-foreground/55">
        {scanning ? <Radio className="size-3.5 text-primary" aria-hidden /> : <Search className="size-3.5" aria-hidden />}
        <p role="status">{scanning ? 'Recherche des salons proches…' : 'Recherche arrêtée'}</p>
        <button
          type="button"
          aria-label={scanning ? 'Arrêter la recherche' : 'Relancer la recherche'}
          onClick={() => setScanning((value) => !value)}
          className="ml-1 grid size-7 place-items-center rounded-full transition-colors hover:bg-fill-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {scanning ? <X className="size-3.5" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
        </button>
      </section>

      <section
        aria-label="Salons disponibles"
        className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-28 pt-4 md:px-10"
      >
        <div
          className="grid w-full max-w-3xl grid-cols-2 items-start justify-items-center gap-x-3 gap-y-12 md:grid-cols-4 md:gap-6"
        >
          {ROOMS.map((room) => {
            const active = selected.id === room.id
            return (
              <button
                key={room.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelected(room)
                  setJoined(false)
                }}
                className="group flex w-full min-w-0 flex-col items-center rounded-2xl px-1 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="relative grid size-24 place-items-center md:size-28">
                  {active && scanning && (
                    <span
                      className="lan-wave absolute inset-0 rounded-full border border-primary/35 motion-reduce:hidden"
                      style={{ animation: 'lan-wave 2.4s ease-out infinite' }}
                    />
                  )}
                  <span
                    className={[
                      'relative grid size-[82px] place-items-center rounded-full border transition-all md:size-[96px]',
                      active
                        ? 'border-primary bg-primary text-primary-foreground shadow-[0_10px_30px_color-mix(in_oklab,var(--primary)_22%,transparent)]'
                        : 'border-border bg-muted text-foreground/70 group-hover:border-primary/50 group-hover:bg-fill-subtle group-hover:text-foreground',
                    ].join(' ')}
                  >
                    <span
                      aria-hidden
                      className={[
                        'absolute right-1.5 top-2 size-2.5 rounded-full border-2',
                        room.activity === 'En activité'
                          ? 'border-primary bg-primary-foreground'
                          : room.activity === 'Disponible'
                            ? 'border-muted bg-primary'
                            : 'border-muted bg-foreground/35',
                      ].join(' ')}
                    />
                    <UsersRound className="size-7 md:size-8" aria-hidden />
                  </span>
                </span>

                <span className="mt-2 max-w-full truncate text-center text-sm font-semibold">
                  {room.name}
                </span>
                <span className="mt-1 text-center text-xs text-foreground/50">
                  {room.people} personnes
                  <span aria-hidden> · </span>
                  {room.activity}
                </span>
              </button>
            )
          })}
        </div>

        {detailsOpen && (
          <aside
            role="dialog"
            aria-label="Appareils proches"
            className="absolute right-3 top-3 z-20 w-[min(18rem,calc(100%-1.5rem))] rounded-2xl border border-border bg-card p-4 shadow-lg md:right-6 md:top-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Appareils proches</h2>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setDetailsOpen(false)}
                className="grid size-8 place-items-center rounded-full text-foreground/60 hover:bg-fill-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {['JD', 'AM', 'LP', 'SK'].map((initials, index) => (
                <div key={initials} className="flex flex-col items-center gap-1.5">
                  <span className="grid aspect-square w-full place-items-center rounded-full bg-muted text-xs font-semibold">
                    {initials}
                  </span>
                  <span className="text-[10px] text-foreground/45">{index === 0 ? 'Vous' : `Appareil ${index + 1}`}</span>
                </div>
              ))}
            </div>
          </aside>
        )}
      </section>

      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-3 py-3 backdrop-blur-md md:px-6">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <div className="hidden min-w-0 flex-1 md:block">
            <p className="truncate text-sm font-semibold">{selected.name}</p>
            <p className="text-xs text-foreground/50">{selected.people} personnes · {selected.activity}</p>
          </div>
          <button
            type="button"
            onClick={() => setJoined(false)}
            className="grid h-11 shrink-0 place-items-center rounded-xl border border-border px-3 text-sm font-semibold text-foreground/70 hover:bg-fill-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:w-28"
          >
            <span className="flex items-center gap-2">
              <Plus className="size-4" aria-hidden />
              <span>Créer</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setJoined(true)}
            className={[
              'h-11 flex-1 rounded-xl px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex-none md:w-44',
              joined
                ? 'border border-primary bg-fill-subtle text-primary'
                : 'bg-primary text-primary-foreground hover:bg-primary-active',
            ].join(' ')}
          >
            {joined ? 'Salon sélectionné' : `Rejoindre ${selected.name}`}
          </button>
        </div>
      </footer>
    </main>
  )
}
