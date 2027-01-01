import * as __generated_prisma_enums from '@/generated/prisma/enums';
import { Schedule, Level, AttendanceStatus } from '@/generated/prisma/browser';
import * as v from 'valibot';
import { InferOutput, InferInput } from 'valibot';
import { PrismaClient, Level as Level$1 } from '@/generated/prisma/client';
import * as _attendancy_user from '@attendancy/user';
import { Organization, UserInfo } from '@attendancy/user';
export { UserStatus } from '@attendancy/user';
import * as _prisma_client_runtime_client from '@prisma/client/runtime/client';

declare const ERROR_CODES: {
    readonly UNAUTHORIZED: "UNAUTHORIZED";
    readonly FORBIDDEN: "FORBIDDEN";
    readonly NOT_FOUND: "NOT_FOUND";
    readonly BAD_REQUEST: "BAD_REQUEST";
    readonly SERVER: "SERVER";
    readonly ORG_NOT_FOUND: "ORG_NOT_FOUND";
    readonly CONFLICT: "CONFLICT";
    readonly UNAVAILABLE: "UNAVAILABLE";
    readonly VALIDATION: "VALIDATION";
};
type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

type ScheduleFilterParams = Partial<Pick<Schedule, 'classId' | 'groupId' | 'teacherId' | 'roomId' | 'weekRecurrenceId' | 'status' | 'confirmed'>> & {
    orgId: string;
    academicYearId?: string;
    rangeStart: Date;
    rangeEnd: Date;
    groupIds?: string[];
};
declare function getSchedules(params: ScheduleFilterParams): Promise<({
    teacher: {
        id: string;
        user: {
            firstName: string | null;
            lastName: string | null;
            avatar_url: string | null;
        };
    };
    room: {
        name: string;
        id: string;
    };
    class: {
        name: string;
        id: string;
    };
    group: {
        name: string;
        id: string;
    } | null;
    course: {
        name: string;
        id: string;
    };
} & {
    id: string;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
    isLocked: boolean;
    classId: string;
    teacherId: string;
    courseId: string;
    scheduleType: __generated_prisma_enums.ScheduleType;
    groupId: string | null;
    status: __generated_prisma_enums.ScheduleStatus;
    notes: string | null;
    roomId: string;
    startTime: Date;
    endTime: Date;
    statusChangedAt: Date | null;
    confirmed: boolean;
    weekRecurrenceId: string | null;
    notifyState: __generated_prisma_enums.ScheduleNotifyState | null;
    notifiedAt: Date | null;
})[]>;
type ScheduleDaysFilterParams = Partial<Pick<Schedule, 'teacherId' | 'classId' | 'groupId' | 'roomId' | 'weekRecurrenceId' | 'status' | 'confirmed'>>;
declare function getTeacherNextSchedule(teacherId: string, orgId: string): Promise<{
    id: string;
    status: __generated_prisma_enums.ScheduleStatus;
    notes: string | null;
    startTime: Date;
    endTime: Date;
    confirmed: boolean;
    room: {
        name: string;
        locationId: string | null;
    };
    class: {
        name: string;
        level: __generated_prisma_enums.Level;
        _count: {
            studentEnrollments: number;
        };
    };
    group: {
        name: string;
        _count: {
            studentGroups: number;
        };
    } | null;
    course: {
        name: string;
        ueCourse: {
            code: string | null;
        };
    };
    session: {
        id: string;
        status: __generated_prisma_enums.SessionStatus;
        checkIn: Date | null;
    } | null;
} | null>;
declare function getTeacherDailySchedule(teacherId: string, orgId: string, dayKey: string): Promise<{
    id: string;
    status: __generated_prisma_enums.ScheduleStatus;
    notes: string | null;
    startTime: Date;
    endTime: Date;
    confirmed: boolean;
    room: {
        name: string;
        locationId: string | null;
    };
    class: {
        name: string;
        level: __generated_prisma_enums.Level;
        _count: {
            studentEnrollments: number;
        };
    };
    group: {
        name: string;
        _count: {
            studentGroups: number;
        };
    } | null;
    course: {
        name: string;
    };
    session: {
        id: string;
        status: __generated_prisma_enums.SessionStatus;
        checkIn: Date | null;
    } | null;
}[]>;

type GetSchedulesDto = Awaited<ReturnType<typeof getSchedules>>;
type GetTeacherNextScheduleDto = Awaited<ReturnType<typeof getTeacherNextSchedule>>;
type GetTeacherDailyScheduleDto = Awaited<ReturnType<typeof getTeacherDailySchedule>>;

declare const createScheduleSchema: v.ObjectSchema<{
    courseId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Cours invalide">]>;
    teacherId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Enseignant invalide">]>;
    roomId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Salle invalide">]>;
    classId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Classe invalide">]>;
    groupId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Groupe invalide">]>, undefined>;
    startTime: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.NonEmptyAction<string, "Heure de début requise">]>;
    endTime: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.NonEmptyAction<string, "Heure de fin requise">]>;
    notes: v.NullableSchema<v.StringSchema<undefined>, undefined>;
    confirmed: v.BooleanSchema<undefined>;
}, undefined>;
type CreateScheduleInput = InferInput<typeof createScheduleSchema>;
type CreateScheduleOutput = InferOutput<typeof createScheduleSchema>;
declare const updateScheduleDataSchema: v.ObjectSchema<{
    courseId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Cours invalide">]>, undefined>;
    teacherId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Enseignant invalide">]>, undefined>;
    roomId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Salle invalide">]>, undefined>;
    classId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Classe invalide">]>, undefined>;
    groupId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Groupe invalide">]>, undefined>;
    startTime: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.NonEmptyAction<string, "Heure de début requise">]>, undefined>;
    endTime: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.NonEmptyAction<string, "Heure de fin requise">]>, undefined>;
    notes: v.OptionalSchema<v.NullableSchema<v.StringSchema<undefined>, undefined>, undefined>;
    confirmed: v.OptionalSchema<v.BooleanSchema<undefined>, undefined>;
    status: v.OptionalSchema<v.PicklistSchema<("PENDING" | "CANCELED" | "COMPLETED" | "MISSED")[], undefined>, undefined>;
}, undefined>;
declare const updateScheduleSchema: v.ObjectSchema<Record<"scheduleId", v.SchemaWithPipe<[v.StringSchema<undefined>, v.UuidAction<string, undefined>]>> & {
    data: v.ObjectSchema<{
        courseId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Cours invalide">]>, undefined>;
        teacherId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Enseignant invalide">]>, undefined>;
        roomId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Salle invalide">]>, undefined>;
        classId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Classe invalide">]>, undefined>;
        groupId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "Groupe invalide">]>, undefined>;
        startTime: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.NonEmptyAction<string, "Heure de début requise">]>, undefined>;
        endTime: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.NonEmptyAction<string, "Heure de fin requise">]>, undefined>;
        notes: v.OptionalSchema<v.NullableSchema<v.StringSchema<undefined>, undefined>, undefined>;
        confirmed: v.OptionalSchema<v.BooleanSchema<undefined>, undefined>;
        status: v.OptionalSchema<v.PicklistSchema<("PENDING" | "CANCELED" | "COMPLETED" | "MISSED")[], undefined>, undefined>;
    }, undefined>;
}, undefined>;
type UpdateScheduleDataInput = InferInput<typeof updateScheduleDataSchema>;
type UpdateScheduleInput = InferInput<typeof updateScheduleSchema>;
declare const getTeacherDailyScheduleSchema: v.ObjectSchema<{
    readonly dayKey: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.IsoDateAction<string, undefined>, v.CheckAction<string, "Jour invalide">]>, () => string>;
}, undefined>;
type GetTeacherDailyScheduleInput = v.InferInput<typeof getTeacherDailyScheduleSchema>;

declare function getTeacherNextScheduleAction({ teacherId }: {
    teacherId: string;
}): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        id: string;
        status: __generated_prisma_enums.ScheduleStatus;
        notes: string | null;
        startTime: Date;
        endTime: Date;
        confirmed: boolean;
        room: {
            name: string;
            locationId: string | null;
        };
        class: {
            name: string;
            level: __generated_prisma_enums.Level;
            _count: {
                studentEnrollments: number;
            };
        };
        group: {
            name: string;
            _count: {
                studentGroups: number;
            };
        } | null;
        course: {
            name: string;
            ueCourse: {
                code: string | null;
            };
        };
        session: {
            id: string;
            status: __generated_prisma_enums.SessionStatus;
            checkIn: Date | null;
        } | null;
    } | null;
    error?: undefined;
}>;
declare function getSchedulesAction(params: Omit<ScheduleFilterParams, 'orgId'>): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: ({
        teacher: {
            id: string;
            user: {
                firstName: string | null;
                lastName: string | null;
                avatar_url: string | null;
            };
        };
        room: {
            name: string;
            id: string;
        };
        class: {
            name: string;
            id: string;
        };
        group: {
            name: string;
            id: string;
        } | null;
        course: {
            name: string;
            id: string;
        };
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        deletedAt: Date | null;
        isLocked: boolean;
        classId: string;
        teacherId: string;
        courseId: string;
        scheduleType: __generated_prisma_enums.ScheduleType;
        groupId: string | null;
        status: __generated_prisma_enums.ScheduleStatus;
        notes: string | null;
        roomId: string;
        startTime: Date;
        endTime: Date;
        statusChangedAt: Date | null;
        confirmed: boolean;
        weekRecurrenceId: string | null;
        notifyState: __generated_prisma_enums.ScheduleNotifyState | null;
        notifiedAt: Date | null;
    })[];
    error?: undefined;
}>;
type GetScheduleDaysInput = {
    month: string;
    filters?: ScheduleDaysFilterParams;
};
declare function getScheduleDaysAction({ month, filters }: GetScheduleDaysInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: string[];
    error?: undefined;
}>;
declare function getTeacherSchedulesAction(params: Omit<ScheduleFilterParams, 'orgId' | 'classId' | 'roomId'>): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: ({
        teacher: {
            id: string;
            user: {
                firstName: string | null;
                lastName: string | null;
                avatar_url: string | null;
            };
        };
        room: {
            name: string;
            id: string;
        };
        class: {
            name: string;
            id: string;
        };
        group: {
            name: string;
            id: string;
        } | null;
        course: {
            name: string;
            id: string;
        };
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        deletedAt: Date | null;
        isLocked: boolean;
        classId: string;
        teacherId: string;
        courseId: string;
        scheduleType: __generated_prisma_enums.ScheduleType;
        groupId: string | null;
        status: __generated_prisma_enums.ScheduleStatus;
        notes: string | null;
        roomId: string;
        startTime: Date;
        endTime: Date;
        statusChangedAt: Date | null;
        confirmed: boolean;
        weekRecurrenceId: string | null;
        notifyState: __generated_prisma_enums.ScheduleNotifyState | null;
        notifiedAt: Date | null;
    })[];
    error?: undefined;
}>;
declare function getTeacherDailyScheduleAction(input?: GetTeacherDailyScheduleInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        id: string;
        status: __generated_prisma_enums.ScheduleStatus;
        notes: string | null;
        startTime: Date;
        endTime: Date;
        confirmed: boolean;
        room: {
            name: string;
            locationId: string | null;
        };
        class: {
            name: string;
            level: __generated_prisma_enums.Level;
            _count: {
                studentEnrollments: number;
            };
        };
        group: {
            name: string;
            _count: {
                studentGroups: number;
            };
        } | null;
        course: {
            name: string;
        };
        session: {
            id: string;
            status: __generated_prisma_enums.SessionStatus;
            checkIn: Date | null;
        } | null;
    }[];
    error?: undefined;
}>;

declare function createScheduleAction(data: CreateScheduleOutput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        teacher: {
            id: string;
            userId: string;
            user: {
                id: string;
                firstName: string | null;
                lastName: string | null;
                avatar_url: string | null;
            };
        };
        room: {
            name: string;
            id: string;
        };
        class: {
            name: string;
            id: string;
        };
        group: {
            name: string;
            id: string;
        } | null;
        course: {
            name: string;
            id: string;
        };
    } & {
        id: string;
        orgId: string;
        createdAt: Date;
        updatedAt: Date;
        deletedAt: Date | null;
        isLocked: boolean;
        classId: string;
        teacherId: string;
        courseId: string;
        scheduleType: __generated_prisma_enums.ScheduleType;
        groupId: string | null;
        status: __generated_prisma_enums.ScheduleStatus;
        notes: string | null;
        roomId: string;
        startTime: Date;
        endTime: Date;
        statusChangedAt: Date | null;
        confirmed: boolean;
        weekRecurrenceId: string | null;
        notifyState: __generated_prisma_enums.ScheduleNotifyState | null;
        notifiedAt: Date | null;
    };
    error?: undefined;
}>;
declare function updateScheduleAction(input: UpdateScheduleInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        teacher: {
            id: string;
            userId: string;
            user: {
                id: string;
                firstName: string | null;
                lastName: string | null;
                avatar_url: string | null;
            };
        };
        room: {
            name: string;
            id: string;
        };
        class: {
            name: string;
            id: string;
        };
        group: {
            name: string;
            id: string;
        } | null;
        course: {
            name: string;
            id: string;
        };
    } & {
        id: string;
        orgId: string;
        createdAt: Date;
        updatedAt: Date;
        deletedAt: Date | null;
        isLocked: boolean;
        classId: string;
        teacherId: string;
        courseId: string;
        scheduleType: __generated_prisma_enums.ScheduleType;
        groupId: string | null;
        status: __generated_prisma_enums.ScheduleStatus;
        notes: string | null;
        roomId: string;
        startTime: Date;
        endTime: Date;
        statusChangedAt: Date | null;
        confirmed: boolean;
        weekRecurrenceId: string | null;
        notifyState: __generated_prisma_enums.ScheduleNotifyState | null;
        notifiedAt: Date | null;
    };
    error?: undefined;
}>;
declare function deleteScheduleAction(scheduleId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: true;
    error?: undefined;
}>;
declare function restoreScheduleAction(scheduleId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        teacher: {
            id: string;
            userId: string;
            user: {
                id: string;
                firstName: string | null;
                lastName: string | null;
                avatar_url: string | null;
            };
        };
        room: {
            name: string;
            id: string;
        };
        class: {
            name: string;
            id: string;
        };
        group: {
            name: string;
            id: string;
        } | null;
        course: {
            name: string;
            id: string;
        };
    } & {
        id: string;
        orgId: string;
        createdAt: Date;
        updatedAt: Date;
        deletedAt: Date | null;
        isLocked: boolean;
        classId: string;
        teacherId: string;
        courseId: string;
        scheduleType: __generated_prisma_enums.ScheduleType;
        groupId: string | null;
        status: __generated_prisma_enums.ScheduleStatus;
        notes: string | null;
        roomId: string;
        startTime: Date;
        endTime: Date;
        statusChangedAt: Date | null;
        confirmed: boolean;
        weekRecurrenceId: string | null;
        notifyState: __generated_prisma_enums.ScheduleNotifyState | null;
        notifiedAt: Date | null;
    };
    error?: undefined;
}>;

declare function getStudentScheduleAction(params: {
    classId: string;
    groupIds: string[];
    rangeStart: Date;
    rangeEnd: Date;
}): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: ({
        teacher: {
            id: string;
            user: {
                firstName: string | null;
                lastName: string | null;
                avatar_url: string | null;
            };
        };
        room: {
            name: string;
            id: string;
        };
        class: {
            name: string;
            id: string;
        };
        group: {
            name: string;
            id: string;
        } | null;
        course: {
            name: string;
            id: string;
        };
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        deletedAt: Date | null;
        isLocked: boolean;
        classId: string;
        teacherId: string;
        courseId: string;
        scheduleType: __generated_prisma_enums.ScheduleType;
        groupId: string | null;
        status: __generated_prisma_enums.ScheduleStatus;
        notes: string | null;
        roomId: string;
        startTime: Date;
        endTime: Date;
        statusChangedAt: Date | null;
        confirmed: boolean;
        weekRecurrenceId: string | null;
        notifyState: __generated_prisma_enums.ScheduleNotifyState | null;
        notifiedAt: Date | null;
    })[];
    error?: undefined;
}>;

/** Schedules de la classe filtrés pour les groupes de l'étudiant. */
declare function getStudentSchedules(groupIds: string[], params: {
    orgId: string;
    classId: string;
    rangeStart: Date;
    rangeEnd: Date;
}): Promise<({
    teacher: {
        id: string;
        user: {
            firstName: string | null;
            lastName: string | null;
            avatar_url: string | null;
        };
    };
    room: {
        name: string;
        id: string;
    };
    class: {
        name: string;
        id: string;
    };
    group: {
        name: string;
        id: string;
    } | null;
    course: {
        name: string;
        id: string;
    };
} & {
    id: string;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
    isLocked: boolean;
    classId: string;
    teacherId: string;
    courseId: string;
    scheduleType: __generated_prisma_enums.ScheduleType;
    groupId: string | null;
    status: __generated_prisma_enums.ScheduleStatus;
    notes: string | null;
    roomId: string;
    startTime: Date;
    endTime: Date;
    statusChangedAt: Date | null;
    confirmed: boolean;
    weekRecurrenceId: string | null;
    notifyState: __generated_prisma_enums.ScheduleNotifyState | null;
    notifiedAt: Date | null;
})[]>;

type GetStudentSchedulesDto = Awaited<ReturnType<typeof getStudentSchedules>>;

declare function getPlanningResourcesAction(classId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        class: {
            id: string;
            name: string;
        };
        rooms: {
            name: string;
            id: string;
        }[];
        groups: {
            name: string;
            id: string;
        }[];
        courses: {
            id: string;
            name: string;
            teachers: {
                id: string;
                name: string;
                email: string;
                avatar_url: string | null;
                isMain: boolean;
            }[];
        }[];
    };
    error?: undefined;
}>;
declare function getOrgPlanningResourcesAction(): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        classes: {
            name: string;
            id: string;
        }[];
        teachers: {
            id: string;
            name: string;
            avatarUrl: string | null;
        }[];
        rooms: {
            name: string;
            id: string;
        }[];
    };
    error?: undefined;
}>;

interface CheckAvailabilityParams {
    start: Date;
    end: Date;
    rooms: {
        id: string;
    }[];
    teachers: {
        id: string;
    }[];
    classes: {
        id: string;
    }[];
    groups?: {
        id: string;
    }[];
    excludeScheduleId?: string;
    orgId: string;
    prismaClient: PrismaClient;
}
interface CheckAvailabilityResult {
    data?: {
        rooms: {
            id: string;
            available: boolean;
        }[];
        teachers: {
            id: string;
            available: boolean;
        }[];
        classes: {
            id: string;
            available: boolean;
        }[];
        groups: {
            id: string;
            available: boolean;
        }[];
    };
    error?: string;
}

interface Occurrence {
    startTime: Date;
    endTime: Date;
    courseId: string;
    teacherId: string;
    roomId: string;
    classId: string;
    orgId: string;
    groupId?: string;
    weekRecurrenceId?: string;
}
type ConflictReason = 'ROOM_OVERLAP' | 'TEACHER_OVERLAP' | 'CLASS_OVERLAP' | 'GROUP_OVERLAP';
type ConflictReport = {
    isValid: boolean;
    total: number;
    skipped: number;
    checked: number;
    conflicts: {
        startTime: Date;
        endTime: Date;
        roomId: string;
        teacherId: string;
        classId: string;
        groupId?: string;
        reason: ConflictReason;
        message: string;
        dbConstraint: string;
        conflictsWith: {
            id: string;
            startTime: Date;
            endTime: Date;
            roomId: string;
            teacherId: string;
            courseId: string;
            classId: string;
            groupId: string | null;
        } | null;
    }[];
};

type CheckAvailabilityActionParams = Omit<CheckAvailabilityParams, 'orgId' | 'prismaClient'>;
declare function checkAvailabilityAction(params: CheckAvailabilityActionParams): Promise<{
    data: NonNullable<CheckAvailabilityResult['data']>;
} | {
    error: string;
}>;
type OccurrenceInput = Omit<Occurrence, 'orgId'>;
type CheckConflictsActionParams = {
    occurrences: OccurrenceInput[];
    weekRecurrenceId?: string;
    excludeScheduleId?: string;
};
declare function checkConflictsAction(params: CheckConflictsActionParams): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: ConflictReport;
    error?: undefined;
}>;

declare function getPlanningResources(classId: string, orgId: string): Promise<{
    class: {
        id: string;
        name: string;
    };
    rooms: {
        name: string;
        id: string;
    }[];
    groups: {
        name: string;
        id: string;
    }[];
    courses: {
        id: string;
        name: string;
        teachers: {
            id: string;
            name: string;
            email: string;
            avatar_url: string | null;
            isMain: boolean;
        }[];
    }[];
} | null>;
/**
 * Ressources planning à l'échelle de l'organisation.
 * Utilisé pour alimenter les filtres de la vue planning globale (Direction).
 *
 * Shape plate — pas de hiérarchie cours/enseignants :
 * - classes  : toutes les classes de l'org
 * - teachers : tous les profs rattachés à au moins un cours de l'org
 * - rooms    : toutes les salles de l'org
 */
declare function getOrgPlanningResources(orgId: string): Promise<{
    classes: {
        name: string;
        id: string;
    }[];
    teachers: {
        id: string;
        name: string;
        avatarUrl: string | null;
    }[];
    rooms: {
        name: string;
        id: string;
    }[];
}>;

type OrgPlanningResources = Awaited<ReturnType<typeof getOrgPlanningResources>>;
type PlanningResources = Awaited<ReturnType<typeof getPlanningResources>>;

type SchedulesResult = Extract<Awaited<ReturnType<typeof getSchedulesAction>>, {
    data: unknown;
}>['data'];
type ScheduleRow = SchedulesResult[number];

declare function getClassesAction({ yearId, programTrackId, name, level }?: {
    yearId?: string;
    programTrackId?: string;
    name?: string;
    level?: Level;
}): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        name: string;
        id: string;
        programTrackId: string;
        level: Level;
        academicYearId: string;
        academicYear: {
            name: string;
            id: string;
        };
        programTrack: {
            name: string;
            id: string;
        };
        _count: {
            courses: number;
            studentEnrollments: number;
        };
    }[];
    error?: undefined;
}>;

declare const getPersonalClassesSchema: v.ObjectSchema<{
    readonly classId: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de classe invalide">]>, undefined>;
}, undefined>;
type GetPersonalClassesInput = v.InferInput<typeof getPersonalClassesSchema>;

declare function getPersonalClassesAction(input?: GetPersonalClassesInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        name: string;
        id: string;
        updatedAt: Date;
        type: __generated_prisma_enums.ClassType;
        _count: {
            courses: number;
            studentEnrollments: number;
        };
    }[];
    error?: undefined;
}>;

/**
 * Liste des classes d'une organisation.
 * Peut être filtrée par année académique et filière.
 */
declare function getClasses({ orgId, yearId, programTrackId, name, level }: {
    orgId: string;
    yearId?: string;
    programTrackId?: string;
    name?: string;
    level?: Level$1;
}): Promise<{
    name: string;
    id: string;
    programTrackId: string;
    level: Level$1;
    academicYearId: string;
    academicYear: {
        name: string;
        id: string;
    };
    programTrack: {
        name: string;
        id: string;
    };
    _count: {
        courses: number;
        studentEnrollments: number;
    };
}[]>;

type GetClassesDto = Awaited<ReturnType<typeof getClasses>>;

declare const deviceIdInputSchema: v.ObjectSchema<{
    readonly deviceId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.MinLengthAction<string, 8, "deviceId invalide">, v.MaxLengthAction<string, 200, undefined>]>;
}, undefined>;
type DeviceIdInput = v.InferInput<typeof deviceIdInputSchema>;
declare const registerDeviceInputSchema: v.ObjectSchema<{
    readonly deviceId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.MinLengthAction<string, 8, "deviceId invalide">, v.MaxLengthAction<string, 200, undefined>]>;
    readonly publicKey: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.RegexAction<string, "Clé publique invalide">]>, undefined>;
    readonly app: v.OptionalSchema<v.PicklistSchema<["TEACHER", "CHAT", "DESKTOP"], "Application inconnue">, undefined>;
}, undefined>;
type RegisterDeviceInput = v.InferInput<typeof registerDeviceInputSchema>;
declare const setPushTokenSchema: v.ObjectSchema<{
    readonly deviceId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.MinLengthAction<string, 8, "deviceId invalide">, v.MaxLengthAction<string, 200, undefined>]>;
    readonly token: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.MinLengthAction<string, 1, "Token invalide">, v.MaxLengthAction<string, 4096, "Token invalide">]>;
    readonly app: v.PicklistSchema<["TEACHER", "CHAT", "DESKTOP"], "Application inconnue">;
}, undefined>;
type SetPushTokenInput = v.InferInput<typeof setPushTokenSchema>;

declare function registerDeviceAction(input: RegisterDeviceInput): Promise<{
    error: string;
    data?: undefined;
} | {
    data: {
        device: {
            id: string;
            revokedAt: Date | null;
        };
        session: {
            id: string;
            createdAt: Date;
            deviceId: string;
        };
        publicKeyMismatch: boolean;
    };
    error?: undefined;
}>;
declare function endSessionAction(input: DeviceIdInput): Promise<{
    error: string;
    data?: undefined;
} | {
    data: boolean;
    error?: undefined;
}>;
declare function setPushTokenAction(input: SetPushTokenInput): Promise<{
    data: boolean;
    error?: undefined;
} | {
    error: string;
    data?: undefined;
}>;

declare const signupPersonalSchema: v.ObjectSchema<{
    readonly email: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.EmailAction<string, "Email invalide">]>;
    readonly password: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.MinLengthAction<string, 8, "Mot de passe trop court">]>;
    readonly next: v.OptionalSchema<v.StringSchema<undefined>, undefined>;
}, undefined>;
type SignupPersonalInput = InferInput<typeof signupPersonalSchema>;

declare function signupPersonalDesktopAction(input: SignupPersonalInput): Promise<{
    error: string;
    data?: undefined;
} | {
    data: {
        email: string;
    };
    error?: undefined;
}>;

declare function getCurrentUserAction(): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: "Not authenticated, please login first.";
    data?: undefined;
} | {
    data: _attendancy_user.ClientUser;
    error?: undefined;
}>;

declare const resourceTypeSchema: v.EnumSchema<{
    readonly COURSE: "COURSE";
    readonly SCHEDULE: "SCHEDULE";
    readonly USER: "USER";
    readonly STUDENT: "STUDENT";
    readonly TEACHER: "TEACHER";
    readonly ROOM: "ROOM";
    readonly LOCATION: "LOCATION";
    readonly PROGRAM: "PROGRAM";
    readonly FILIERE: "FILIERE";
    readonly ATTENDANCE: "ATTENDANCE";
    readonly GRADE: "GRADE";
    readonly CLASS: "CLASS";
    readonly GROUP: "GROUP";
    readonly MESSAGE: "MESSAGE";
    readonly JUSTIFICATION: "JUSTIFICATION";
    readonly INVITATION: "INVITATION";
    readonly NOTE: "NOTE";
}, undefined>;
declare const notificationEventSchema: v.EnumSchema<{
    readonly CREATED: "CREATED";
    readonly UPDATED: "UPDATED";
    readonly REJECTED: "REJECTED";
    readonly CANCELED: "CANCELED";
    readonly CONFIRMED: "CONFIRMED";
    readonly ASSIGNED: "ASSIGNED";
    readonly UNASSIGNED: "UNASSIGNED";
}, undefined>;
declare const updateCourseReminderSchema: v.ObjectSchema<{
    readonly courseReminderDelay: v.NullableSchema<v.PicklistSchema<readonly [5, 10, 15, 30, 60], "Délai non proposé">, undefined>;
}, undefined>;
type UpdateCourseReminderInput = v.InferInput<typeof updateCourseReminderSchema>;

declare function getNotifications(limit?: number): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        id: string;
        orgId: string | null;
        createdAt: Date;
        updatedAt: Date;
        message: string;
        resourceType: __generated_prisma_enums.Resource | null;
        resourceId: string | null;
        event: __generated_prisma_enums.NotificationEvent | null;
        read: boolean;
        metadata: _prisma_client_runtime_client.JsonValue;
    }[];
    error?: undefined;
}>;
declare function getUnread(limit?: number): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        id: string;
        orgId: string | null;
        createdAt: Date;
        updatedAt: Date;
        message: string;
        resourceType: __generated_prisma_enums.Resource | null;
        resourceId: string | null;
        event: __generated_prisma_enums.NotificationEvent | null;
        read: boolean;
        metadata: _prisma_client_runtime_client.JsonValue;
    }[];
    error?: undefined;
}>;
declare function getUnreadCount(): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: number;
    error?: undefined;
}>;

declare function markNotificationAsRead(notificationId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: true;
    error?: undefined;
}>;
declare function markAllRead(): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: true;
    error?: undefined;
}>;
declare function deleteNotification(notificationId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: true;
    error?: undefined;
}>;

declare function getCourseReminderPreferenceAction(): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        courseReminderDelay: number | null;
    };
    error?: undefined;
}>;

declare function updateCourseReminderPreferenceAction(input: UpdateCourseReminderInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        courseReminderDelay: number | null;
    };
    error?: undefined;
}>;

declare const notifyChannelMembersSchema: v.ObjectSchema<{
    readonly channelId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de canal invalide">]>;
    readonly messageId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de message invalide">]>;
    readonly excludedIds: v.OptionalSchema<v.SchemaWithPipe<readonly [v.ArraySchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, undefined>]>, undefined>, v.MaxLengthAction<string[], 500, undefined>]>, readonly []>;
}, undefined>;
type NotifyChannelMembersInput = v.InferInput<typeof notifyChannelMembersSchema>;

/**
 * Notifie les membres d'un canal d'un nouveau message (en ligne ou non).
 * L'expéditeur et son organisation viennent de la session, jamais du client, et
 * le contenu vient de la base : un push ne peut annoncer qu'un message réel,
 * écrit par l'expéditeur, dans ce canal, et non supprimé.
 * `excludedIds` ne peut que réduire la liste des destinataires, jamais l'élargir.
 */
declare function notifyChannelMembersAction(input: NotifyChannelMembersInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: true;
    error?: undefined;
}>;

declare function getNotificationsForUser(userId: string, limit?: number): Promise<{
    id: string;
    orgId: string | null;
    createdAt: Date;
    updatedAt: Date;
    message: string;
    resourceType: __generated_prisma_enums.Resource | null;
    resourceId: string | null;
    event: __generated_prisma_enums.NotificationEvent | null;
    read: boolean;
    metadata: _prisma_client_runtime_client.JsonValue;
}[]>;
declare function getUnreadNotificationsForUser(userId: string, limit?: number): Promise<{
    id: string;
    orgId: string | null;
    createdAt: Date;
    updatedAt: Date;
    message: string;
    resourceType: __generated_prisma_enums.Resource | null;
    resourceId: string | null;
    event: __generated_prisma_enums.NotificationEvent | null;
    read: boolean;
    metadata: _prisma_client_runtime_client.JsonValue;
}[]>;
declare function getUnreadCountForUser(userId: string): Promise<number>;

type GetNotificationsForUserDto = Awaited<ReturnType<typeof getNotificationsForUser>>;
type GetUnreadNotificationsForUserDto = Awaited<ReturnType<typeof getUnreadNotificationsForUser>>;
type GetUnreadCountForUserDto = Awaited<ReturnType<typeof getUnreadCountForUser>>;

type NotificationItem = Awaited<ReturnType<typeof getNotificationsForUser>>[number];

declare const createMessageSchema: v.ObjectSchema<{
    id: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de message invalide">]>;
    createdAt: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.IsoTimestampAction<string, "Date invalide">, v.TransformAction<string, Date>, v.CheckAction<Date, "Date invalide">]>, undefined>;
    content: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.MinLengthAction<string, 1, "Le message ne peut pas être vide">, v.MaxLengthAction<string, 4000, "Message trop long">]>;
    channelId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de canal invalide">]>;
    parentId: v.OptionalSchema<v.NullableSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID parent invalide">]>, undefined>, undefined>;
    signature: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.LengthAction<string, 88, "Signature invalide">, v.Base64Action<string, "Signature invalide">, v.TransformAction<string, Uint8Array<ArrayBuffer>>]>, undefined>;
}, undefined>;
type CreateMessageInput = v.InferInput<typeof createMessageSchema>;
declare const relayedMessageSchema: v.ObjectSchema<{
    readonly id: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de message invalide">]>;
    readonly channelId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de canal invalide">]>;
    readonly authorId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID d'auteur invalide">]>;
    readonly content: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.MinLengthAction<string, 1, "Le message ne peut pas être vide">, v.MaxLengthAction<string, 4000, "Message trop long">]>;
    readonly parentId: v.OptionalSchema<v.NullableSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID parent invalide">]>, undefined>, undefined>;
    readonly createdAt: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.IsoTimestampAction<string, "Date invalide">, v.TransformAction<string, Date>, v.CheckAction<Date, "Date invalide">]>;
    readonly signature: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.LengthAction<string, 88, "Signature invalide">, v.Base64Action<string, "Signature invalide">, v.TransformAction<string, Uint8Array<ArrayBuffer>>]>;
}, undefined>;
type RelayedMessageOutput = v.InferOutput<typeof relayedMessageSchema>;
declare const relayedBatchSchema: v.SchemaWithPipe<readonly [v.ArraySchema<v.UnknownSchema, "Lot invalide">, v.MaxLengthAction<unknown[], 100, "Lot trop grand">]>;
type RelayedBatchInput = v.InferInput<typeof relayedBatchSchema>;
declare const getBridgeMessagesSchema: v.ObjectSchema<{
    readonly channels: v.SchemaWithPipe<readonly [v.ArraySchema<v.ObjectSchema<{
        readonly channelId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de canal invalide">]>;
        readonly cursor: v.OptionalSchema<v.ObjectSchema<{
            readonly updatedAt: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.IsoTimestampAction<string, "Date de curseur invalide">, v.TransformAction<string, Date>, v.CheckAction<Date, "Date de curseur invalide">]>;
            readonly id: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de curseur invalide">]>, undefined>;
        }, undefined>, undefined>;
    }, undefined>, "Lot invalide">, v.MinLengthAction<{
        channelId: string;
        cursor?: {
            updatedAt: Date;
            id?: string | undefined;
        } | undefined;
    }[], 1, "Lot vide">, v.MaxLengthAction<{
        channelId: string;
        cursor?: {
            updatedAt: Date;
            id?: string | undefined;
        } | undefined;
    }[], 20, "Trop de canaux">]>;
}, undefined>;
type GetBridgeMessagesInput = v.InferInput<typeof getBridgeMessagesSchema>;
declare const updateMessageDataSchema: v.ObjectSchema<{
    content: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.MinLengthAction<string, 1, "Le message ne peut pas être vide">, v.MaxLengthAction<string, 4000, "Message trop long">]>, undefined>;
}, undefined>;
type UpdateMessageDataInput = v.InferInput<typeof updateMessageDataSchema>;
declare const updateMessageSchema: v.ObjectSchema<Record<"messageId", v.SchemaWithPipe<[v.StringSchema<undefined>, v.UuidAction<string, undefined>]>> & {
    data: v.ObjectSchema<{
        content: v.OptionalSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.MinLengthAction<string, 1, "Le message ne peut pas être vide">, v.MaxLengthAction<string, 4000, "Message trop long">]>, undefined>;
    }, undefined>;
}, undefined>;
type UpdateMessageInput = v.InferInput<typeof updateMessageSchema>;
declare const getMessagesSchema: v.ObjectSchema<{
    readonly channelId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de canal invalide">]>;
}, undefined>;
type GetMessagesInput = v.InferInput<typeof getMessagesSchema>;
declare const getOlderMessagesSchema: v.ObjectSchema<{
    readonly channelId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de canal invalide">]>;
    readonly before: v.ObjectSchema<{
        readonly createdAt: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.IsoTimestampAction<string, "Date de curseur invalide">, v.TransformAction<string, Date>, v.CheckAction<Date, "Date de curseur invalide">]>;
        readonly id: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de curseur invalide">]>;
    }, undefined>;
}, undefined>;
type GetOlderMessagesInput = v.InferInput<typeof getOlderMessagesSchema>;

declare function getMessagesAction(input: GetMessagesInput): Promise<{
    readonly error: "Accès refusé au canal";
    readonly code: "FORBIDDEN";
} | {
    error: string;
    code: "UNAUTHORIZED" | "FORBIDDEN" | "SERVER" | "ORG_NOT_FOUND";
    data?: undefined;
} | {
    error: string;
    code?: undefined;
    data?: undefined;
} | {
    data: {
        parent: {
            id: string;
            deleted: boolean;
            content: string | null;
            user: {
                id: string;
                firstName: string | null;
                lastName: string | null;
            } | null;
        } | null;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        channelId: string;
        content: string;
        editedAt: Date | null;
        parentId: string | null;
        user: {
            id: string;
            updatedAt: Date;
            firstName: string | null;
            lastName: string | null;
            avatar_url: string | null;
        } | null;
    }[];
    error?: undefined;
    code?: undefined;
}>;
/**
 * Page de messages antérieurs au curseur `before` (le plus ancien message déjà chargé).
 * La taille de page est fixée côté serveur : le client ne la choisit pas.
 */
declare function getOlderMessagesAction(input: GetOlderMessagesInput): Promise<{
    readonly error: "Accès refusé au canal";
    readonly code: "FORBIDDEN";
} | {
    error: string;
    code: "UNAUTHORIZED" | "FORBIDDEN" | "SERVER" | "ORG_NOT_FOUND";
    data?: undefined;
} | {
    error: string;
    code?: undefined;
    data?: undefined;
} | {
    data: {
        items: {
            parent: {
                id: string;
                deleted: boolean;
                content: string | null;
                user: {
                    id: string;
                    firstName: string | null;
                    lastName: string | null;
                } | null;
            } | null;
            id: string;
            createdAt: Date;
            updatedAt: Date;
            channelId: string;
            content: string;
            editedAt: Date | null;
            parentId: string | null;
            user: {
                id: string;
                updatedAt: Date;
                firstName: string | null;
                lastName: string | null;
                avatar_url: string | null;
            } | null;
        }[];
        hasMore: boolean;
    };
    error?: undefined;
    code?: undefined;
}>;

declare function createMessageAction(input: CreateMessageInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    data: {
        id: string;
        created: boolean;
        createdAt: Date;
    };
}>;
declare function updateMessageAction(input: UpdateMessageInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        parent: {
            id: string;
            deleted: boolean;
            content: string | null;
            user: {
                id: string;
                firstName: string | null;
                lastName: string | null;
            } | null;
        } | null;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        channelId: string;
        content: string;
        editedAt: Date | null;
        parentId: string | null;
        user: {
            id: string;
            updatedAt: Date;
            firstName: string | null;
            lastName: string | null;
            avatar_url: string | null;
        } | null;
    };
    error?: undefined;
}>;
declare function removeMessageAction(messageId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        id: string;
    };
    error?: undefined;
}>;

declare function getMessages(channelId: string, orgId: string, limit?: number): Promise<{
    parent: {
        id: string;
        deleted: boolean;
        content: string | null;
        user: {
            id: string;
            firstName: string | null;
            lastName: string | null;
        } | null;
    } | null;
    id: string;
    createdAt: Date;
    updatedAt: Date;
    channelId: string;
    content: string;
    editedAt: Date | null;
    parentId: string | null;
    user: {
        id: string;
        updatedAt: Date;
        firstName: string | null;
        lastName: string | null;
        avatar_url: string | null;
    } | null;
}[]>;

declare function createRelayedMessage({ orgId, uploaderId, ...message }: RelayedMessageOutput & {
    uploaderId: string;
    orgId: string;
}): Promise<{
    id: string;
    created: boolean;
    createdAt: Date;
}>;

type BridgeCursor = {
    updatedAt: Date;
    id?: string;
};

type RelayedResult = {
    id: string;
    data: Awaited<ReturnType<typeof createRelayedMessage>>;
} | {
    id: string | null;
    error: string;
    code: string;
};
declare function createRelayedMessagesAction(input: RelayedBatchInput): Promise<{
    error: string;
    code: "UNAUTHORIZED" | "FORBIDDEN" | "SERVER" | "ORG_NOT_FOUND";
    data?: undefined;
} | {
    error: string;
    code: "VALIDATION";
    data?: undefined;
} | {
    data: RelayedResult[];
    error?: undefined;
    code?: undefined;
}>;

declare function getBridgeMessagesAction(input: GetBridgeMessagesInput): Promise<{
    error: string;
    code: "UNAUTHORIZED" | "FORBIDDEN" | "SERVER" | "ORG_NOT_FOUND";
    data?: undefined;
} | {
    error: string;
    code: "VALIDATION";
    data?: undefined;
} | {
    data: ({
        items: {
            signature: string | null;
            id: string;
            createdAt: Date;
            updatedAt: Date;
            userId: string | null;
            channelId: string;
            content: string;
            parentId: string | null;
            user: {
                firstName: string | null;
                lastName: string | null;
            } | null;
        }[];
        more: boolean;
        next: BridgeCursor;
        channelId: string;
    } | {
        data?: undefined;
        error: string;
        code: ErrorCode;
        channelId: string;
    })[];
    error?: undefined;
    code?: undefined;
}>;

type GetMessagesDto = Awaited<ReturnType<typeof getMessages>>;

declare const getTeacherPastSessionsSchema: v.ObjectSchema<{
    readonly teacherId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID invalide">]>;
    readonly page: v.SchemaWithPipe<readonly [v.NumberSchema<undefined>, v.IntegerAction<number, undefined>, v.MinValueAction<number, 1, "Page invalide">]>;
}, undefined>;
type GetTeacherPastSessionsInput = v.InferInput<typeof getTeacherPastSessionsSchema>;
declare const completeSessionSchema: v.ObjectSchema<{
    readonly scheduleId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID invalide">]>;
    readonly excludedIds: v.ArraySchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID invalide">]>, undefined>;
    readonly presentStudentIds: v.ArraySchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID invalide">]>, undefined>;
    readonly notes: v.ArraySchema<v.ObjectSchema<{
        readonly studentId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID invalide">]>;
        readonly note: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.MaxLengthAction<string, 500, "Note trop longue (500 caractères max)">]>;
    }, undefined>, undefined>;
}, undefined>;
type CompleteSessionInput = v.InferInput<typeof completeSessionSchema>;

declare function getTeacherPastSessionsAction(input: GetTeacherPastSessionsInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        sessions: {
            id: string;
            status: __generated_prisma_enums.SessionStatus;
            attendanceValidatedAt: Date | null;
            schedule: {
                id: string;
                startTime: Date;
                endTime: Date;
                room: {
                    name: string;
                };
                class: {
                    name: string;
                };
                group: {
                    name: string;
                } | null;
                course: {
                    name: string;
                };
                attendances: {
                    status: __generated_prisma_enums.AttendanceStatus;
                }[];
            };
        }[];
        hasNext: boolean;
    };
    error?: undefined;
}>;
declare function getSessionReportAction(sessionId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        schedule: {
            id: string;
            teacherId: string;
            startTime: Date;
            endTime: Date;
            scheduleType: __generated_prisma_enums.ScheduleType;
            status: __generated_prisma_enums.ScheduleStatus;
            notes: string | null;
            courseName: string;
            courseCode: string;
            roomName: string;
            className: string;
            classLevel: __generated_prisma_enums.Level;
            groupName: string | null;
            teacher: {
                firstName: string;
                lastName: string;
                email: string;
            };
        };
        organization: {
            name: string;
            logo: string | null;
        };
        session: {
            id: string;
            status: __generated_prisma_enums.SessionStatus;
            checkIn: Date | null;
            checkOut: Date | null;
            durationMinutes: number | null;
            isLate: boolean;
        };
        summary: {
            total: number;
            attended: number;
            rate: number;
            present: number;
            late: number;
            absent: number;
            excused: number;
        };
        attendances: {
            id: string;
            status: "PRESENT" | "LATE" | "ABSENT" | "EXCUSED";
            recordedAt: Date;
            notes: string | null;
            student: {
                id: string;
                firstName: string;
                lastName: string;
                email: string;
            };
        }[];
    };
    error?: undefined;
}>;

type StartSessionInput$1 = {
    scheduleId: string;
    coords: {
        lat: number;
        lng: number;
    } | null;
};
declare function startSessionAction({ scheduleId, coords }: StartSessionInput$1): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        sessionId: string;
        checkIn: Date;
        isLate: boolean;
        locationId: string | null;
        checkInMethod: string;
    };
    error?: undefined;
}>;
declare function completeSessionAction(input: CompleteSessionInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        alreadyCompleted: boolean;
        presentUserIds: string[];
        absentUserIds: string[];
        excusedUserIds: string[];
        absentStudentIds: string[];
        audience: number;
        sessionId: string;
        durationMinutes: number;
    };
    error?: undefined;
}>;

declare function generateTokenAction(sessionId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        token: string;
        expiresAt: Date;
        url: string;
    };
    error?: undefined;
}>;

declare function getTeacherPastSessions(teacherId: string, orgId: string, page: number): Promise<{
    sessions: {
        id: string;
        status: __generated_prisma_enums.SessionStatus;
        attendanceValidatedAt: Date | null;
        schedule: {
            id: string;
            startTime: Date;
            endTime: Date;
            room: {
                name: string;
            };
            class: {
                name: string;
            };
            group: {
                name: string;
            } | null;
            course: {
                name: string;
            };
            attendances: {
                status: __generated_prisma_enums.AttendanceStatus;
            }[];
        };
    }[];
    hasNext: boolean;
}>;

type GetTeacherPastSessionsDto = Awaited<ReturnType<typeof getTeacherPastSessions>>;

declare function getScheduleAttendancesAction({ scheduleId }: {
    scheduleId: string;
}): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        id: string;
        status: __generated_prisma_enums.AttendanceStatus;
        recordedAt: Date;
        student: {
            user: {
                id: string;
                firstName: string | null;
                lastName: string | null;
                avatar_url: string | null;
            };
        };
    }[];
    error?: undefined;
}>;
declare function getScheduleClosingRosterAction({ scheduleId }: {
    scheduleId: string;
}): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        schedule: {
            courseName: string;
            startTime: Date;
            endTime: Date;
            checkIn: Date | null;
            endedAutomatically: boolean;
        };
        students: {
            studentId: string;
            firstName: string | null;
            lastName: string | null;
            avatarUrl: string | null;
            attendanceId: string | null;
            status: __generated_prisma_enums.AttendanceStatus | null;
            note: string;
            permissionReason: string | null;
        }[];
    };
    error?: undefined;
}>;

declare function confirmAttendanceAction({ attendanceId }: {
    attendanceId: string;
}): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        id: string;
        status: AttendanceStatus;
        userId: string;
        confirmed: boolean;
    };
    error?: undefined;
}>;
declare function confirmAllAttendancesAction({ scheduleId }: {
    scheduleId: string;
}): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        confirmed: number;
        userIds: string[];
    };
    error?: undefined;
}>;

/**
 * Présences d'une séance, cloisonnées par organisation.
 * `teacherId` limite en plus la lecture aux séances de cet enseignant.
 */
declare function getScheduleAttendances(scheduleId: string, { orgId, teacherId }: {
    orgId: string;
    teacherId?: string;
}): Promise<{
    id: string;
    status: AttendanceStatus;
    recordedAt: Date;
    student: {
        user: {
            id: string;
            firstName: string | null;
            lastName: string | null;
            avatar_url: string | null;
        };
    };
}[]>;

type GetScheduleAttendancesDto = Awaited<ReturnType<typeof getScheduleAttendances>>;

declare const getChannelMuteByUserSchema: v.ObjectSchema<{
    readonly channelId: v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID de canal invalide">]>;
}, undefined>;
type GetChannelMuteByUserInput = v.InferInput<typeof getChannelMuteByUserSchema>;
declare const updateChannelMuteSchema: v.ObjectSchema<Record<"channelId", v.SchemaWithPipe<[v.StringSchema<undefined>, v.UuidAction<string, undefined>]>> & {
    data: v.ObjectSchema<{
        readonly muted: v.BooleanSchema<undefined>;
    }, undefined>;
}, undefined>;
type UpdateChannelMuteInput = v.InferInput<typeof updateChannelMuteSchema>;

declare function getChannelMuteByUserAction(input: GetChannelMuteByUserInput): Promise<{
    error: string;
    code: "UNAUTHORIZED" | "FORBIDDEN" | "SERVER" | "ORG_NOT_FOUND";
    data?: undefined;
} | {
    error: string;
    code?: undefined;
    data?: undefined;
} | {
    data: {
        muted: boolean;
    };
    error?: undefined;
    code?: undefined;
}>;

declare function updateChannelMuteByUserAction(input: UpdateChannelMuteInput): Promise<{
    error: string;
    code: "UNAUTHORIZED" | "FORBIDDEN" | "SERVER" | "ORG_NOT_FOUND";
    data?: undefined;
} | {
    error: string;
    code?: undefined;
    data?: undefined;
} | {
    data: {
        muted: boolean;
    };
    error?: undefined;
    code?: undefined;
}>;

declare function getChannelsAction(): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        name: string | null;
        id: string;
        createdAt: Date;
        type: __generated_prisma_enums.ChannelType;
        classId: string | null;
        groupId: string | null;
        isPrivate: boolean;
    }[];
    error?: undefined;
}>;
declare function getChannelAction(channelId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        name: string | null;
        id: string;
        createdAt: Date;
        type: __generated_prisma_enums.ChannelType;
        classId: string | null;
        groupId: string | null;
        isPrivate: boolean;
    } | null;
    error?: undefined;
}>;

declare const createChannelSchema: v.SchemaWithPipe<readonly [v.ObjectSchema<{
    type: v.PicklistSchema<readonly ["CLASS", "GROUP", "ORG", "DM"], "Type de channel invalide">;
    name: v.OptionalSchema<v.NullableSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.MinLengthAction<string, 1, "Nom requis">, v.MaxLengthAction<string, 100, undefined>]>, undefined>, undefined>;
    isPrivate: v.OptionalSchema<v.BooleanSchema<undefined>, undefined>;
    classId: v.OptionalSchema<v.NullableSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID invalide">]>, undefined>, undefined>;
    groupId: v.OptionalSchema<v.NullableSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.UuidAction<string, "ID invalide">]>, undefined>, undefined>;
}, undefined>, v.CheckAction<{
    type: "CLASS" | "GROUP" | "ORG" | "DM";
    name?: string | null | undefined;
    isPrivate?: boolean | undefined;
    classId?: string | null | undefined;
    groupId?: string | null | undefined;
}, "classId requis pour un channel CLASS">, v.CheckAction<{
    type: "CLASS" | "GROUP" | "ORG" | "DM";
    name?: string | null | undefined;
    isPrivate?: boolean | undefined;
    classId?: string | null | undefined;
    groupId?: string | null | undefined;
}, "groupId requis pour un channel GROUP">, v.CheckAction<{
    type: "CLASS" | "GROUP" | "ORG" | "DM";
    name?: string | null | undefined;
    isPrivate?: boolean | undefined;
    classId?: string | null | undefined;
    groupId?: string | null | undefined;
}, "Un channel ne peut cibler à la fois une classe et un groupe">]>;
type CreateChannelInput = v.InferInput<typeof createChannelSchema>;
declare const updateChannelDataSchema: v.ObjectSchema<{
    name: v.OptionalSchema<v.NullableSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.MinLengthAction<string, 1, "Nom requis">, v.MaxLengthAction<string, 100, undefined>]>, undefined>, undefined>;
    isPrivate: v.OptionalSchema<v.BooleanSchema<undefined>, undefined>;
}, undefined>;
type UpdateChannelDataInput = v.InferInput<typeof updateChannelDataSchema>;
declare const updateChannelSchema: v.ObjectSchema<Record<"channelId", v.SchemaWithPipe<[v.StringSchema<undefined>, v.UuidAction<string, undefined>]>> & {
    data: v.ObjectSchema<{
        name: v.OptionalSchema<v.NullableSchema<v.SchemaWithPipe<readonly [v.StringSchema<undefined>, v.TrimAction, v.MinLengthAction<string, 1, "Nom requis">, v.MaxLengthAction<string, 100, undefined>]>, undefined>, undefined>;
        isPrivate: v.OptionalSchema<v.BooleanSchema<undefined>, undefined>;
    }, undefined>;
}, undefined>;
type UpdateChannelInput = v.InferInput<typeof updateChannelSchema>;

declare function createChannelAction(input: CreateChannelInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        name: string | null;
        id: string;
        createdAt: Date;
        type: __generated_prisma_enums.ChannelType;
        classId: string | null;
        groupId: string | null;
        isPrivate: boolean;
    };
    error?: undefined;
}>;
declare function updateChannelAction(input: UpdateChannelInput): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        name: string | null;
        id: string;
        createdAt: Date;
        type: __generated_prisma_enums.ChannelType;
        classId: string | null;
        groupId: string | null;
        isPrivate: boolean;
    };
    error?: undefined;
}>;
declare function removeChannelAction(channelId: string): Promise<{
    data?: undefined;
    error: string;
    code: ErrorCode;
} | {
    error: string;
    data?: undefined;
} | {
    data: {
        id: string;
    };
    error?: undefined;
}>;

declare function getChannels(orgId: string): Promise<{
    name: string | null;
    id: string;
    createdAt: Date;
    type: __generated_prisma_enums.ChannelType;
    classId: string | null;
    groupId: string | null;
    isPrivate: boolean;
}[]>;
declare function getChannel(channelId: string, orgId: string): Promise<{
    name: string | null;
    id: string;
    createdAt: Date;
    type: __generated_prisma_enums.ChannelType;
    classId: string | null;
    groupId: string | null;
    isPrivate: boolean;
} | null>;

type GetChannelsDto = Awaited<ReturnType<typeof getChannels>>;
type GetChannelDto = Awaited<ReturnType<typeof getChannel>>;

declare const ACTIONS: {
    readonly getSchedulesAction: typeof getSchedulesAction;
    readonly createScheduleAction: typeof createScheduleAction;
    readonly updateScheduleAction: typeof updateScheduleAction;
    readonly deleteScheduleAction: typeof deleteScheduleAction;
    readonly restoreScheduleAction: typeof restoreScheduleAction;
    readonly getScheduleDaysAction: typeof getScheduleDaysAction;
    readonly getTeacherSchedulesAction: typeof getTeacherSchedulesAction;
    readonly getTeacherDailyScheduleAction: typeof getTeacherDailyScheduleAction;
    readonly getTeacherNextScheduleAction: typeof getTeacherNextScheduleAction;
    readonly getStudentScheduleAction: typeof getStudentScheduleAction;
    readonly getPlanningResourcesAction: typeof getPlanningResourcesAction;
    readonly getOrgPlanningResourcesAction: typeof getOrgPlanningResourcesAction;
    readonly checkConflictsAction: typeof checkConflictsAction;
    readonly checkAvailabilityAction: typeof checkAvailabilityAction;
    readonly getClassesAction: typeof getClassesAction;
    readonly getPersonalClassesAction: typeof getPersonalClassesAction;
    readonly registerDeviceAction: typeof registerDeviceAction;
    readonly endSessionAction: typeof endSessionAction;
    readonly setPushTokenAction: typeof setPushTokenAction;
    readonly getCurrentUserAction: typeof getCurrentUserAction;
    readonly signupPersonalDesktopAction: typeof signupPersonalDesktopAction;
    readonly getNotifications: typeof getNotifications;
    readonly getUnread: typeof getUnread;
    readonly getUnreadCount: typeof getUnreadCount;
    readonly markNotificationAsRead: typeof markNotificationAsRead;
    readonly markAllRead: typeof markAllRead;
    readonly deleteNotification: typeof deleteNotification;
    readonly getCourseReminderPreferenceAction: typeof getCourseReminderPreferenceAction;
    readonly updateCourseReminderPreferenceAction: typeof updateCourseReminderPreferenceAction;
    readonly notifyChannelMembersAction: typeof notifyChannelMembersAction;
    readonly getMessagesAction: typeof getMessagesAction;
    readonly getOlderMessagesAction: typeof getOlderMessagesAction;
    readonly createMessageAction: typeof createMessageAction;
    readonly createRelayedMessagesAction: typeof createRelayedMessagesAction;
    readonly getBridgeMessagesAction: typeof getBridgeMessagesAction;
    readonly updateMessageAction: typeof updateMessageAction;
    readonly removeMessageAction: typeof removeMessageAction;
    readonly startSessionAction: typeof startSessionAction;
    readonly completeSessionAction: typeof completeSessionAction;
    readonly generateTokenAction: typeof generateTokenAction;
    readonly getTeacherPastSessionsAction: typeof getTeacherPastSessionsAction;
    readonly getSessionReportAction: typeof getSessionReportAction;
    readonly getScheduleAttendancesAction: typeof getScheduleAttendancesAction;
    readonly confirmAttendanceAction: typeof confirmAttendanceAction;
    readonly confirmAllAttendancesAction: typeof confirmAllAttendancesAction;
    readonly getScheduleClosingRosterAction: typeof getScheduleClosingRosterAction;
    readonly getChannelMuteByUserAction: typeof getChannelMuteByUserAction;
    readonly updateChannelMuteByUserAction: typeof updateChannelMuteByUserAction;
    readonly getChannelsAction: typeof getChannelsAction;
    readonly getChannelAction: typeof getChannelAction;
    readonly createChannelAction: typeof createChannelAction;
    readonly updateChannelAction: typeof updateChannelAction;
    readonly removeChannelAction: typeof removeChannelAction;
};

/**
 * Champs critiques : servent à autoriser ou à rejouer une invitation.
 * Ne doivent jamais atteindre un composant client.
 */
declare const SENSITIVE_USER_KEYS: readonly ["invited_by", "invitationType"];
declare const SENSITIVE_ORGANIZATION_KEYS: readonly ["responsable", "studentId", "teacherId", "parentId", "directionId"];
type PublicOrganization = Omit<Organization, (typeof SENSITIVE_ORGANIZATION_KEYS)[number]>;
/**
 * UserInfo sans les champs critiques : le type à utiliser dans tous les composants client.
 * Pour un besoin ponctuel : `PublicUserInfo & { phone_verified: boolean }`.
 */
type PublicUserInfo = Omit<UserInfo, (typeof SENSITIVE_USER_KEYS)[number] | 'organization'> & {
    organization?: PublicOrganization;
};

type ResourceType = v.InferOutput<typeof resourceTypeSchema>;
type NotificationEvent = v.InferOutput<typeof notificationEventSchema>;

type Actions = typeof ACTIONS;
type ApiClient = {
    [K in keyof Actions]: (...args: Parameters<Actions[K]>) => Promise<Awaited<ReturnType<Actions[K]>>>;
};
type ApiAction = keyof ApiClient;
type ApiInput<K extends ApiAction> = Parameters<ApiClient[K]>[0];
type ApiOutput<K extends ApiAction> = Awaited<ReturnType<ApiClient[K]>>;
type StartSessionInput = ApiInput<'startSessionAction'>;

export type { ApiAction, ApiClient, ApiInput, ApiOutput, CheckAvailabilityActionParams, ConflictReport, CreateChannelInput, CreateMessageInput, CreateScheduleInput, GetChannelDto, GetChannelsDto, GetClassesDto, GetMessagesDto, GetNotificationsForUserDto, GetScheduleAttendancesDto, GetScheduleDaysInput, GetSchedulesDto, GetStudentSchedulesDto, GetTeacherDailyScheduleDto, GetTeacherNextScheduleDto, GetTeacherPastSessionsDto, GetUnreadCountForUserDto, GetUnreadNotificationsForUserDto, NotificationEvent, NotificationItem, OrgPlanningResources, PlanningResources, PublicOrganization, PublicUserInfo, ResourceType, ScheduleRow, StartSessionInput, UpdateChannelDataInput, UpdateMessageDataInput, UpdateScheduleDataInput };
