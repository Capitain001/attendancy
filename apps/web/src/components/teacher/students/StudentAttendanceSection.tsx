// src/components/teacher/students/StudentAttendanceSection.tsx
import { ArrowLeft, TriangleAlert } from "lucide-react";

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
        <section className="flex flex-col gap-6 px-4 pt-2 pb-6">
            <header className="flex items-center justify-between gap-4">
                <button
                    type="button"
                    onClick={onBack}
                    aria-label="Retour"
                    className="inline-flex min-h-9 shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    <ArrowLeft aria-hidden="true" className="size-4" />
                </button>
                <h2 className="text-lg font-semibold text-foreground">Présence</h2>
            </header>

            {isPending ? (
                <div aria-busy="true" aria-label="Chargement" className="flex flex-col gap-3">
                    <Skeleton className="h-12 rounded-xs" />
                    <Skeleton className="h-14 rounded-xs" />
                    <Skeleton className="h-32 rounded-xs" />
                </div>
            ) : error ? (
                <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
                    <p className="text-sm text-destructive">{error}</p>
                    <Button type="button" variant="outline" className="rounded-xs" onClick={onRetry}>
                        Réessayer
                    </Button>
                </div>
            ) : attendance.total === 0 ? (
                <p className="border-t border-foreground/15 py-8 text-center text-sm text-foreground/50">
                    Aucune séance validée pour le moment.
                </p>
            ) : (
                <AttendanceContent attendance={attendance} />
            )}
        </section>
    );
}

function AttendanceContent({ attendance }: { attendance: Attendance }) {
    const { rate, counts, total, isAbsentee, coursesWithConsecutiveAbsences, rateByCourse, sessions } =
        attendance;
    const hasConsecutiveAbsences = coursesWithConsecutiveAbsences.length > 0;
    const isSingleCourse = rateByCourse.length === 1;

    return (
        <>
            <div className="space-y-4">
                <div className="flex items-baseline justify-between">
                    <span
                        className={`text-3xl font-semibold tabular-nums ${isAbsentee ? "text-destructive" : "text-foreground"
                            }`}
                    >
                        {formatRate(rate)}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-foreground/50">
                        {total} séance{total > 1 ? "s" : ""}
                    </span>
                </div>

                <dl className="grid grid-cols-4 divide-x divide-foreground/15 border-y border-foreground/15 py-2.5 text-center">
                    {COUNTERS.map(({ status, label }) => {
                        const isAlert = status === "ABSENT" && hasConsecutiveAbsences;
                        return (
                            <div key={status} className="flex flex-col-reverse gap-0.5 px-1">
                                <dt
                                    className={`text-[11px] ${isAlert ? "text-destructive/80" : "text-foreground/50"
                                        }`}
                                >
                                    {label}
                                </dt>
                                <dd
                                    className={`font-mono text-base font-semibold tabular-nums ${isAlert ? "text-destructive" : "text-foreground/90"
                                        }`}
                                >
                                    {counts[status] ?? 0}
                                </dd>
                            </div>
                        );
                    })}
                </dl>
            </div>

            {!isSingleCourse && rateByCourse.length > 1 && (
                <div className="space-y-2">
                    <h3 className="text-xs font-medium text-foreground/50">Par cours</h3>
                    <ul className="divide-y divide-foreground/15 border-t border-foreground/15 text-sm">
                        {rateByCourse.map((course) => (
                            <li key={course.courseId} className="flex items-center justify-between gap-4 py-2.5">
                                <span className="min-w-0 truncate text-foreground/90">
                                    {course.courseName}
                                </span>
                                <span className="shrink-0 font-mono text-xs tabular-nums text-foreground/60">
                                    {formatRate(course.rate)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div className="space-y-2">
                <h3 className="text-xs font-medium text-foreground/50">Dernières séances</h3>
                <ul className="divide-y divide-foreground/15 border-t border-foreground/15 text-sm">
                    {sessions.map(({ id, startTime, courseName, status }) => (
                        <li key={id} className="flex items-center justify-between gap-4 py-2.5">
                            <div className="min-w-0">
                                {!isSingleCourse && (
                                    <p className="truncate font-medium text-foreground/90">
                                        {courseName}
                                    </p>
                                )}
                                <p className={isSingleCourse ? "text-foreground/90" : "text-xs text-foreground/50"}>
                                    {new Date(startTime).toLocaleDateString("fr-FR", {
                                        weekday: "short",
                                        day: "numeric",
                                        month: "short",
                                    })}
                                </p>
                            </div>
                            <span className="shrink-0 text-xs text-foreground/75">
                                {STATUS_LABELS[status]}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        </>
    );
}

function Alert({ children }: { children: React.ReactNode }) {
    return (
        <li className="flex items-start gap-2">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span>{children}</span>
        </li>
    );
}