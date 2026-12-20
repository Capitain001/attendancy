
Voici la solution complète. Je n'ai rien compilé.

## 1. `src/utils/server/select.ts`
Inchangé (avec le commentaire remis).

## 2. `services/course/database/course.selects.ts`

```ts
import type { Prisma } from '@/generated/prisma/client'
import type { NarrowSelect, SelectMask } from '@/utils/server/select'

// Plafond : ton ancien select de getCourseDetail, tel quel. Rien d'autre ne sort jamais.
export const COURSE_DETAIL_SELECT = {
  id: true,
  name: true,
  credits: true,
  /* …tout le reste de l'ancien select… */
  schedules: {
    where: { deletedAt: null },
    select: { id: true, startTime: true, endTime: true, status: true, room: { select: { id: true, name: true } } },
    orderBy: { startTime: 'asc' },
  },
} as const satisfies Prisma.CourseSelect

export type CourseDetailMask = SelectMask<typeof COURSE_DETAIL_SELECT>

type AsSelect<T> = T extends Prisma.CourseSelect ? T : never

// Type du résultat pour un masque : dérivé de Prisma, jamais écrit à la main.
export type CourseDetailResult<M extends CourseDetailMask | true = true> = Prisma.CourseGetPayload<{
  select: AsSelect<NarrowSelect<typeof COURSE_DETAIL_SELECT, M>>
}>
```

## 3. `services/course/database/index.ts`

```ts
export * from './course.selects'
```

## 4. `services/course/database/course.queries.ts`

```ts
import type { Prisma } from '@/generated/prisma/client'
import { COURSE_DETAIL_SELECT } from './course.selects'

// `select` est optionnel : les appels existants à deux arguments continuent de marcher.
export async function getCourseDetail(
  courseId: string,
  orgId: string,
  select: Prisma.CourseSelect = COURSE_DETAIL_SELECT,
) {
  'use cache'
  cacheTag(CACHE.COURSE(orgId))
  cacheTag(CACHE.COURSE(orgId, courseId))
  cacheLife(CACHE.COURSE.life)
  return prisma.course.findFirst({
    where: { id: courseId, orgId, deletedAt: null },
    select,
  })
}
```

## 5. `services/course/actions/course.queries.ts`

```ts
import { narrowSelect } from '@/utils/server/select'
import {
  COURSE_DETAIL_SELECT,
  getCourseDetail,
  type CourseDetailMask,
  type CourseDetailResult,
} from '../database'

export async function getCourseDetailAction<const M extends CourseDetailMask | true = true>(input: {
  id: string
  select?: M
}) {
  const auth = await authAccess()
  if (!auth.data) return { error: auth.error }
  const { orgId } = auth.data

  // Calculé avant l'appel mis en cache : deux masques équivalents partagent la même entrée.
  let select
  try {
    select = narrowSelect(COURSE_DETAIL_SELECT, input.select ?? true)
  } catch {
    return { error: 'Sélection invalide' }
  }

  try {
    const data = await getCourseDetail(input.id, orgId, select)
    if (!data) return { error: 'Cours introuvable' }
    return { data: data as CourseDetailResult<M> }
  } catch (e) {
    return { error: e instanceof Error ? e.message : ERRORS.SERVER }
  }
}
```

`select: null` donne tout le plafond, comme si `select` était omis.

## 6. `services/course/types.ts`

```ts
import type { CourseDetailMask, CourseDetailResult } from './database/course.selects'

export type { CourseDetailMask }
export type CourseDetailDto<M extends CourseDetailMask | true = true> = NonNullable<CourseDetailResult<M>>

// Compat : les imports existants gardent le plafond complet.
export type GetCourseDetailDto = CourseDetailDto
```

Retire `GetCourseDetailDto` de `generated.types.ts`, et exclus cette action du `ReturnType` du générateur (elle est générique).

## 7. Côté feature perso

```ts
// features/personal-course/select.ts : la « vue », sans registre, définie là où elle sert
import type { CourseDetailMask } from '@/services/course'

export const PERSONAL_COURSE_SELECT = {
  id: true,
  name: true,
  credits: true,
  class: { name: true },
  schedules: { id: true, startTime: true, endTime: true, room: { name: true } },
} as const satisfies CourseDetailMask
```

```ts
// page.tsx
const result = await getCourseDetailAction({ id: courseId, select: PERSONAL_COURSE_SELECT })
```

```ts
// PersonalCourseDetail.tsx (et les autres composants)
import type { CourseDetailDto } from '@/services/course'
type Course = CourseDetailDto<typeof PERSONAL_COURSE_SELECT>
```

## 8. Hook client (exemple)

```ts
export function useCourseDetail<const M extends CourseDetailMask | true = true>(id: string, select?: M) {
  return useQuery({
    // Le select dans la clé : deux masques ne partagent pas la même entrée.
    queryKey: ['course', 'detail', id, select ?? true],
    queryFn: async () => {
      const res = await getCourseDetailAction({ id, select })
      if ('error' in res) throw new Error(res.error)
      return res.data
    },
  })
}
```

Avec la vue en dernier dans la clé, `invalidateQueries({ queryKey: ['course', 'detail', id] })` touche tous les masques.

## À vérifier 

- Les `as const satisfies CourseDetailMask` ne sont pas des objets figés. Si `M` s'infère en `boolean` plutôt qu'en `true`, le typage du résultat se dégrade.
- Je n'ai pas testé l'action générique, ni `'use cache'` avec un `select` en argument. Passe `bunx next typegen`, puis `tsc` et un `next build`.
- La clé de cache dépend de la façon dont Next sérialise l'objet `select`. L'ordre canonique des clés est garanti par `narrow`, donc des masques équivalents donnent le même select.