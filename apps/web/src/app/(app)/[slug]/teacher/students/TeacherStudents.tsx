// src/app/(app)/[slug]/teacher/students/TeacherStudents.tsx
'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ResponsiveDrawer } from '@/components/ui/custom/ResponsiveDrawer'
import { StudentDetail, type StudentEnrollment } from '@/components/teacher/students/StudentDetail'
import { cn, getInitials } from '@/lib/utils'

interface ClassGroup {
  classId: string
  className: string
  students: StudentEnrollment[]
}

interface TeacherStudentsProps {
  groups: ClassGroup[]
}

function studentName(user: StudentEnrollment['student']['user']) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ')
  return name || 'Étudiant sans nom'
}

function matchesQuery(enrollment: StudentEnrollment, query: string) {
  if (!query) return true
  const q = query.toLowerCase().trim()
  const { firstName, lastName, email, phone } = enrollment.student.user
  const haystack = [
    firstName,
    lastName,
    email,
    phone,
    ...enrollment.studentGroups.map((sg) => sg.group.name),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(q)
}

export function TeacherStudents({ groups }: TeacherStudentsProps) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<{ enrollment: StudentEnrollment; classId: string } | null>(
    null,
  )

  // Un étudiant présent dans plusieurs classes est répété dans chacune d'elles.
  const visibleGroups = useMemo(
    () =>
      groups
        .map((g) => ({ ...g, students: g.students.filter((s) => matchesQuery(s, query)) }))
        .filter((g) => !query || g.students.length > 0),
    [groups, query],
  )

  const hasResults = visibleGroups.length > 0

  return (
    <div className="flex flex-col gap-6 px-4 pt-4 pb-8 sm:px-6">
      <h1 className="text-xl font-semibold text-foreground">Liste des étudiants</h1>

      {groups.length === 0 ? (
        <EmptyClasses />
      ) : (
        <>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground/40"
            />
            <Input
              type="search"
              aria-label="Rechercher un étudiant"
              placeholder="Rechercher un étudiant…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-11 rounded-xs pl-9"
            />
          </div>

          {hasResults ? (
            <div className="flex flex-col gap-4">
              {visibleGroups.map((g) => (
                <ClassSection
                  key={g.classId}
                  title={g.className}
                  count={g.students.length}
                  forceOpen={query.length > 0}
                >
                  {g.students.length === 0 ? (
                    <p className="px-1 pb-2 text-sm text-foreground/40">
                      Aucun étudiant inscrit.
                    </p>
                  ) : (
                    <StudentList
                      students={g.students}
                      onSelect={(enrollment) => setSelected({ enrollment, classId: g.classId })}
                    />
                  )}
                </ClassSection>
              ))}
            </div>
          ) : (
            <NoResults onReset={() => setQuery('')} />
          )}
        </>
      )}

      <ResponsiveDrawer
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
        title={selected ? studentName(selected.enrollment.student.user) : 'Étudiant'}
        description="Détail de l'étudiant"
      >
        {selected && (
          <StudentDetail
            key={selected.enrollment.id}
            enrollment={selected.enrollment}
            classId={selected.classId}
          />
        )}
      </ResponsiveDrawer>
    </div>
  )
}

function ClassSection({
  title,
  count,
  forceOpen = false,
  defaultOpen = true,
  children,
}: {
  title: string
  count: number
  forceOpen?: boolean
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [openState, setOpenState] = useState(defaultOpen)
  // Pendant une recherche, tout reste ouvert pour ne pas cacher les résultats.
  const open = forceOpen || openState

  return (
    <section className="flex flex-col">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpenState((v) => !v)}
          disabled={forceOpen}
          className="flex w-full cursor-pointer select-none items-center justify-between rounded-xs px-1 py-2.5 text-left transition-colors hover:bg-muted/40 active:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent"
        >
          <span className="flex items-baseline gap-2 text-sm font-semibold text-foreground/70">
            {title}
            <span className="font-mono text-xs font-normal tabular-nums text-foreground/50">
              {count}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'size-4 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.87,0,0.13,1)]',
              open && 'rotate-180',
              forceOpen && 'opacity-30',
            )}
          />
        </button>
      </h2>

      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-in-out',
          open ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </section>
  )
}

function StudentList({
  students,
  onSelect,
}: {
  students: StudentEnrollment[]
  onSelect: (student: StudentEnrollment) => void
}) {
  return (
    <ul className="divide-y divide-foreground/[0.06]">
      {students.map((enrollment) => {
        const user = enrollment.student.user
        const groupLabel = enrollment.studentGroups.map((sg) => sg.group.name).join(', ')

        return (
          <li key={enrollment.id}>
            <button
              type="button"
              onClick={() => onSelect(enrollment)}
              className="flex h-12 w-full cursor-pointer items-center gap-3 px-1 text-left text-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                aria-hidden="true"
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground/10 text-[10px] font-medium text-foreground/60"
              >
                {getInitials(user.firstName, user.lastName)}
              </span>
              <span className="min-w-0 flex-1 truncate text-foreground/80">
                {studentName(user)}
              </span>
              {groupLabel && (
                <span className="max-w-[40%] shrink-0 truncate text-xs text-foreground/40">
                  {groupLabel}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function NoResults({ onReset }: { onReset: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xs border border-dashed border-foreground/15 px-6 py-12 text-center">
      <p className="text-sm font-medium text-foreground/70">Aucun étudiant trouvé</p>
      <Button
        variant="ghost"
        size="sm"
        onClick={onReset}
        className="rounded-xs text-xs text-muted-foreground hover:text-foreground"
      >
        Effacer la recherche
      </Button>
    </div>
  )
}

function EmptyClasses() {
  return (
    <div className="flex flex-col items-center gap-1 rounded-xs border border-dashed border-foreground/15 px-6 py-16 text-center">
      <p className="text-sm font-medium text-foreground/70">Aucune classe assignée</p>
      <p className="text-xs text-foreground/40">
        Les classes qui vous sont attribuées apparaîtront ici.
      </p>
    </div>
  )
}