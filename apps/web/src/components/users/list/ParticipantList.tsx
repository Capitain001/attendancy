// src/components/users/list/ParticipantList.tsx
import Link from 'next/link'

import { LiveUserIcon } from '@/components/RealTime/UserIcon'
import { Skeleton } from '@/components/users/avatars/skeleton-1'
import { cn } from '@/lib/utils'
import type { GetStudentsDto } from '@/services/student'
import { getStudentName } from '@/components/personal/teacher/utils'

// Assez d'éléments pour remplir la 1re ligne sur les grands écrans (le reste est masqué)
const SKELETON_COUNT = 12

interface ParticipantListProps {
  participants: GetStudentsDto
  isLoading?: boolean
  /** Lien vers la liste complète ; si absent, la colonne « Voir + » n'est pas rendue */
  moreHref?: string
  className?: string
}

export function ParticipantList({
  participants,
  isLoading = false,
  moreHref,
  className,
}: ParticipantListProps) {
  return (
    <div className={cn('flex min-w-0 items-start gap-2', className)}>
      <ul
        aria-busy={isLoading}
        className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,60px)] grid-rows-[auto] auto-rows-[0px] gap-x-2 gap-y-0 overflow-hidden"
      >
        {isLoading
          ? Array.from({ length: SKELETON_COUNT }, (_, i) => (
              <li key={i} className="flex w-15 flex-col items-center gap-1.5">
                <Skeleton rounded width={40} height={40} />
                <Skeleton width={36} height={11} />
              </li>
            ))
          : participants.map(({ id, user }) => (
              <li key={id}>
                <LiveUserIcon
                  userId={user.id}
                  avatarUrl={user.avatar_url ?? undefined}
                  name={getStudentName(user)}
                  showName
                  className="w-15"
                  avatarClassName="size-10 border-0"
                />
              </li>
            ))}
      </ul>

      {moreHref && (
        <Link
          href={moreHref}
          aria-label={
            isLoading
              ? 'Voir les étudiants'
              : `Voir les ${participants.length} étudiants inscrits`
          }
          className="group flex w-15 shrink-0 flex-col items-center gap-1.5 focus-visible:outline-none"
        >
          {isLoading ? (
            <Skeleton rounded width={40} height={40} />
          ) : (
            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-sm font-semibold tabular-nums text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary group-focus-visible:ring-2 group-focus-visible:ring-ring">
              {participants.length}
            </span>
          )}
          <span className="text-[11px] text-muted-foreground group-hover:text-foreground group-hover:underline">
            Voir +
          </span>
        </Link>
      )}
    </div>
  )
}