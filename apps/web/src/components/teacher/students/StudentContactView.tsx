// src/components/teacher/students/StudentContactView.tsx
"use client";

import { useState } from "react";
import { ChevronRight, Mail, Phone } from "lucide-react";

import { StudentAvatar } from "@/components/personal/teacher/student/StudentAvatar";
import { getStudentName } from "@/components/personal/teacher/utils";
import { PhotoViewer } from "@/components/tools/PhotoViewer";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAverage } from "@/services/evaluation/utils";
import { formatNoteDate } from "./note-date";
import type { StudentEnrollment } from "./StudentDetail";

export function StudentContactView({
    enrollment,
    courses,
    selectedCourseId,
    onSelectCourse,
    isCoursesPending,
    coursesError,
    onRetryCourses,
    attendanceRate,
    hasAttendanceAlert,
    isAttendancePending,
    attendanceError,
    onOpenAttendance,
    evaluationAverage,
    isAverageBelowPassing,
    isEvaluationsPending,
    evaluationsError,
    onOpenEvaluations,
    lastNoteDate,
    isNotesPending,
    notesError,
    onOpenNotes,
}: {
    enrollment: StudentEnrollment;
    courses: { id: string; name: string }[];
    selectedCourseId: string | null;
    onSelectCourse: (courseId: string) => void;
    isCoursesPending: boolean;
    coursesError: string | null;
    onRetryCourses: () => void;
    attendanceRate: number | null;
    /** Taux sous le seuil ou absences consécutives. */
    hasAttendanceAlert: boolean;
    isAttendancePending: boolean;
    attendanceError: string | null;
    onOpenAttendance: () => void;
    /** null = aucune note comptée. */
    evaluationAverage: number | null;
    isAverageBelowPassing: boolean;
    isEvaluationsPending: boolean;
    evaluationsError: string | null;
    onOpenEvaluations: () => void;
    lastNoteDate: Date | null;
    isNotesPending: boolean;
    notesError: string | null;
    onOpenNotes: () => void;
}) {
    const { student, createdAt } = enrollment;
    const { user } = student;
    const name = getStudentName(user);
    const avatarUrl = user.avatar_url;
    const [isPhotoOpen, setIsPhotoOpen] = useState(false);

    return (
        <>
            <div className="flex flex-col items-center gap-2 px-6 pb-6 pt-4 text-center">
                {avatarUrl ? (
                    <button
                        type="button"
                        onClick={() => setIsPhotoOpen(true)}
                        aria-label="Voir la photo"
                        className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                        <StudentAvatar user={user} className="size-20" />
                    </button>
                ) : (
                    <StudentAvatar user={user} className="size-20" />
                )}
                <h2 className="text-lg font-semibold leading-tight">{name}</h2>
                <p className="text-xs text-muted-foreground">
                    Inscrit depuis le{" "}
                    {createdAt.toLocaleDateString("fr-FR", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                    })}
                </p>
            </div>

            <div className="grid grid-cols-2 gap-2 px-4">
                {user.phone ? (
                    <a
                        href={`tel:${user.phone}`}
                        className="flex h-11 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-medium text-primary-foreground"
                    >
                        <Phone className="size-4" />
                        Appeler
                    </a>
                ) : (
                    <span className="flex h-11 items-center justify-center gap-2 rounded-xl bg-muted text-sm text-muted-foreground">
                        <Phone className="size-4" />
                        Indisponible
                    </span>
                )}
                <a
                    href={`mailto:${user.email}`}
                    className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-medium"
                >
                    <Mail className="size-4" />
                    Mail
                </a>
            </div>

            <dl className="mt-6 divide-y divide-border/40 px-4 text-sm">
                <div className="flex justify-between gap-4 py-3">
                    <dt className="text-muted-foreground">Email</dt>
                    <dd className="truncate font-medium">{user.email}</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                    <dt className="text-muted-foreground">Téléphone</dt>
                    <dd className="font-medium">{user.phone || "Non renseigné"}</dd>
                </div>
            </dl>

            <div className="mt-3 px-4 text-sm">
                {courses.length > 0 ? (
                    <div className="divide-y divide-border/40 border-t border-border/40">
                        {courses.length > 1 && (
                            <div>
                                <Select
                                    value={selectedCourseId ?? ""}
                                    onValueChange={onSelectCourse}
                                >
                                    <SelectTrigger
                                        aria-label="Cours"
                                        className="h-auto w-full justify-between gap-1.5 border-0 bg-transparent px-0 py-3 font-medium shadow-none focus-visible:ring-0 data-[size=default]:h-auto dark:bg-transparent dark:hover:bg-transparent"
                                    >
                                        <span className="font-normal text-muted-foreground">Cours</span>
                                        <span className="ml-auto truncate">
                                            <SelectValue />
                                        </span>
                                    </SelectTrigger>
                                    <SelectContent>
                                        {courses.map(({ id, name }) => (
                                            <SelectItem key={id} value={id}>
                                                {name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        <button
                            type="button"
                            onClick={onOpenAttendance}
                            className="flex w-full items-center justify-between gap-4 py-3 text-left transition-opacity hover:opacity-75"
                        >
                            <span className="text-muted-foreground">Présence</span>
                            <span className="flex items-center gap-1.5">
                                {isAttendancePending ? (
                                    <Skeleton aria-label="Chargement de la présence" className="h-4 w-10" />
                                ) : attendanceError ? (
                                    // Le détail et « Réessayer » sont dans la section
                                    <span className="text-muted-foreground">Indisponible</span>
                                ) : attendanceRate === null ? (
                                    <span className="text-muted-foreground">Aucune séance</span>
                                ) : (
                                    <span
                                        className={`font-medium tabular-nums ${hasAttendanceAlert ? "text-destructive" : ""}`}
                                    >
                                        {attendanceRate} %
                                    </span>
                                )}
                                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={onOpenEvaluations}
                            className="flex w-full items-center justify-between gap-4 py-3 text-left transition-opacity hover:opacity-75"
                        >
                            <span className="text-muted-foreground">Évaluations</span>
                            <span className="flex items-center gap-1.5">
                                {isEvaluationsPending ? (
                                    <Skeleton aria-label="Chargement des évaluations" className="h-4 w-14" />
                                ) : evaluationsError ? (
                                    <span className="text-muted-foreground">Indisponible</span>
                                ) : evaluationAverage === null ? (
                                    <span className="text-muted-foreground">Aucune note</span>
                                ) : (
                                    <span
                                        className={`font-medium tabular-nums ${isAverageBelowPassing ? "text-destructive" : ""}`}
                                    >
                                        {formatAverage(evaluationAverage)}
                                    </span>
                                )}
                                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                            </span>
                        </button>
                    </div>
                ) : (
                    <div className="border-t border-border/40 py-4 text-center text-muted-foreground">
                        {isCoursesPending ? (
                            <Skeleton aria-label="Chargement des cours" className="h-6" />
                        ) : coursesError ? (
                            <div role="alert" className="flex flex-col items-center gap-3">
                                <p>{coursesError}</p>
                                <Button type="button" variant="outline" onClick={onRetryCourses}>
                                    Réessayer
                                </Button>
                            </div>
                        ) : (
                            <p>Aucun cours dans cette classe.</p>
                        )}
                    </div>
                )}
            </div>

            {/* Bloc à part : le suivi ne dépend pas du sélecteur de cours */}
            <div className="mt-4 px-4 pb-6 text-sm">
                <button
                    type="button"
                    onClick={onOpenNotes}
                    className="flex w-full items-center justify-between gap-4 border-t border-border/40 py-3 text-left transition-opacity hover:opacity-75"
                >
                    <span className="text-muted-foreground">Suivi</span>
                    <span className="flex items-center gap-1.5">
                        {isNotesPending ? (
                            <Skeleton aria-label="Chargement du suivi" className="h-4 w-16" />
                        ) : notesError ? (
                            <span className="text-muted-foreground">Indisponible</span>
                        ) : lastNoteDate === null ? (
                            <span className="text-muted-foreground">Aucune note</span>
                        ) : (
                            <span className="font-medium">{formatNoteDate(lastNoteDate)}</span>
                        )}
                        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                    </span>
                </button>
            </div>

            {avatarUrl && (
                <PhotoViewer
                    name={name}
                    avatarUrl={avatarUrl}
                    open={isPhotoOpen}
                    onOpenChange={setIsPhotoOpen}
                />
            )}
        </>
    );
}
