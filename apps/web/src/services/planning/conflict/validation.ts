// src/services/planning/conflict/validation.ts
import * as v from 'valibot'

export const uidSchema = v.pipe(v.string(), v.uuid())

const resourceList = v.array(v.object({ id: v.string() }))

// UUID et volume restent vérifiés par checkAvailability.
export const checkAvailabilityParamsSchema = v.object({
  start:             v.date(),
  end:               v.date(),
  rooms:             resourceList,
  teachers:          resourceList,
  classes:           resourceList,
  groups:            v.optional(resourceList),
  excludeScheduleId: v.optional(v.string()),
})

export const checkConflictsParamsSchema = v.object({
  weekRecurrenceId:  v.optional(uidSchema),
  excludeScheduleId: v.optional(uidSchema),
  occurrences: v.array(
    v.object({
      startTime:        v.date(),
      endTime:          v.date(),
      courseId:         uidSchema,
      teacherId:        uidSchema,
      roomId:           uidSchema,
      classId:          uidSchema,
      groupId:          v.optional(uidSchema),
      weekRecurrenceId: v.optional(uidSchema),
    }),
  ),
})

export type CheckConflictsParams = v.InferOutput<typeof checkConflictsParamsSchema>
