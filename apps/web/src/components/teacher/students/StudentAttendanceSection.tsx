// src/components/teacher/students/StudentAttendanceSection.tsx
import { ChevronLeft, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { AttendanceStatus } from "@/generated/prisma/browser";
import type { buildTeacherStudentAttendance } from "@/services/attendance/helpers/teacher-student-attendance";
import { CONSECUTIVE_ABSENCES_THRESHOLD } from "@/services/attendance/policy";

type Attendance = ReturnType<typeof buildTeacherStudentAttendance>;

const STATUS_LABELS: Record<AttendanceStatus, string> = {
    PRESENT: "Présent",
    LATE: "En retard",
    ABSENT: "Absent",
    EXCUSED: "Excusé",
    PENDING: "En attente",
};

const COUNTERS = [
    { status: "PRESENT", label: "Présences" },
    { status: "LATE", label: "Retards" },
    { status: "ABSENT", label: "Absences" },
    { status: "EXCUSED", label: "Excusées" },
] as const;

const formatRate = (rate: number | null) => (rate === null ? "—" : `${rate} %`);

export function StudentAttendanceSection({
    attendance,
    isPending,
    error,
    onRetry,
    onBack,
}: {
    attendance: Attendance;
    isPending: boolean;
    error: string | null;
    onRetry: () => void;
    onBack: () => void;
}) {
    return (
        <section className="flex flex-col gap-5 px-4 pb-6 pt-2">
            <header className="flex items-center justify-between">
                <button
                    type="button"
                    onClick={onBack}
                    aria-label="Retour"
                    className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                    <ChevronLeft className="size-5" />
                </button>
                <h2 className="text-base font-semibold">Présence</h2>
            </header>

            {isPending ? (
                <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-3">
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                    <Skeleton className="h-32" />
                </div>
            ) : error ? (
                <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
                    <p className="text-sm text-muted-foreground">{error}</p>
                    <Button type="button" variant="outline" onClick={onRetry}>
                        Réessayer
                    </Button>
                </div>
            ) : attendance.total === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                    Aucune séance validée pour le moment.
                </p>
            ) : (
                <AttendanceContent attendance={attendance} />
            )}
        </section>
    );
}

function AttendanceContent({ attendance }: { attendance: Attendance }) {
    const { rate, counts, isAbsentee, coursesWithConsecutiveAbsences, rateByCourse, sessions } =
        attendance;

    return (
        <>
            <p className="text-center text-3xl font-semibold tabular-nums">{formatRate(rate)}</p>

            {(isAbsentee || coursesWithConsecutiveAbsences.length > 0) && (
                <ul className="flex flex-col gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                    {isAbsentee && <Alert>Taux de présence faible</Alert>}
                    {coursesWithConsecutiveAbsences.map(({ courseId, courseName }) => (
                        <Alert key={courseId}>
                            {CONSECUTIVE_ABSENCES_THRESHOLD} absences d’affilée ou plus en {courseName}
                        </Alert>
                    ))}
                </ul>
            )}

            <dl className="grid grid-cols-4 gap-2 text-center">
                {COUNTERS.map(({ status, label }) => (
                    <div key={status} className="flex flex-col-reverse rounded-xl bg-muted py-2">
                        <dt className="text-[11px] text-muted-foreground">{label}</dt>
                        <dd className="text-lg font-semibold tabular-nums">{counts[status] ?? 0}</dd>
                    </div>
                ))}
            </dl>

            {rateByCourse.length > 1 && (
                <div>
                    <h3 className="mb-1 text-xs font-semibold text-muted-foreground">Par cours</h3>
                    <ul className="divide-y divide-border/40 text-sm">
                        {rateByCourse.map((course) => (
                            <li key={course.courseId} className="flex justify-between gap-4 py-2">
                                <span className="truncate">{course.courseName}</span>
                                <span className="shrink-0 font-medium tabular-nums">
                                    {formatRate(course.rate)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div>
                <h3 className="mb-1 text-xs font-semibold text-muted-foreground">Dernières séances</h3>
                <ul className="divide-y divide-border/40 text-sm">
                    {sessions.map(({ id, startTime, courseName, status, isJustified }) => (
                        <li key={id} className="flex items-center justify-between gap-4 py-2">
                            <div className="min-w-0">
                                <p className="truncate font-medium">{courseName}</p>
                                <p className="text-xs text-muted-foreground">
                                    {new Date(startTime).toLocaleDateString("fr-FR", {
                                        weekday: "short",
                                        day: "numeric",
                                        month: "short",
                                    })}
                                </p>
                            </div>
                            <div className="shrink-0 text-right">
                                <p>{STATUS_LABELS[status]}</p>
                                {isJustified && (
                                    <p className="text-xs text-muted-foreground">Justifiée</p>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            </div>
        </>
    );
}

function Alert({ children }: { children: React.ReactNode }) {
    return (
        <li className="flex items-center gap-2">
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            <span>{children}</span>
        </li>
    );
}
