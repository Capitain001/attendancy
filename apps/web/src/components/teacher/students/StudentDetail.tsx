// src/components/teacher/students/StudentDetail.tsx
"use client";

import { useMemo, useState } from "react";

import type { getStudentsEnrollmentsAction } from "@/services/student-enrollment";
import { useTeacherStudentAttendance } from "@/hooks/data/attendances/use-teacher-student-attendance";
import { useTeacherStudentEvaluations } from "@/hooks/data/evaluation/use-teacher-student-evaluations";
import { useTeacherClassCourses } from "@/hooks/data/courses/use-teacher-class-courses";
import { useLocalStorage } from "@/hooks/utils/use-local-storage";
import { buildTeacherStudentAttendance } from "@/services/attendance/utils";
import { buildTeacherStudentEvaluations } from "@/services/evaluation/utils";
import { StudentAttendanceSection } from "./StudentAttendanceSection";
import { StudentEvaluationsSection } from "./StudentEvaluationsSection";
import { StudentContactView } from "./StudentContactView";
import { StudentNoteEditor } from "./StudentNoteEditor";
import { StudentNotesSection, type StudentNote } from "./StudentNotesSection";
import { useStudentNotes } from "@/hooks/data/notes/use-student-notes";

export type EnrollmentDTO = NonNullable<
    Extract<
        Awaited<ReturnType<typeof getStudentsEnrollmentsAction>>,
        { data: unknown }
    >["data"]
>[number];

export type StudentEnrollment = Pick<
    EnrollmentDTO,
    "id" | "createdAt" | "student" | "studentGroups"
>;

type View =
    | { name: "contact" | "attendance" | "evaluations" | "notes" }
    /** `note: null` = nouvelle note. */
    | { name: "editor"; note: StudentNote | null };

export function StudentDetail({
    enrollment,
    classId,
}: {
    enrollment: StudentEnrollment;
    classId: string;
}) {
    const [view, setView] = useState<View>({ name: "contact" });
    // Le suivi concerne l'étudiant : indépendant du cours sélectionné
    const studentNotes = useStudentNotes(enrollment.student.id);
    const [storedCourseId, setStoredCourseId] = useLocalStorage<string | null>(
        `attendancy-teacher-student-course:${classId}`,
        null,
    );
    const teacherCourses = useTeacherClassCourses(classId);
    // Cours mémorisé s'il existe toujours, sinon le premier. null = aucun cours.
    const selectedCourseId =
        teacherCourses.courses.find(({ id }) => id === storedCourseId)?.id ??
        teacherCourses.courses[0]?.id ??
        null;
    const studentAttendance = useTeacherStudentAttendance(
        enrollment.student.id,
        classId,
        { enabled: Boolean(selectedCourseId) },
    );
    const attendance = useMemo(
        () => buildTeacherStudentAttendance(studentAttendance.rows, selectedCourseId),
        [studentAttendance.rows, selectedCourseId],
    );

    const studentEvaluations = useTeacherStudentEvaluations(enrollment.id, classId, {
        enabled: Boolean(selectedCourseId),
    });
    const evaluationSummary = useMemo(
        () => buildTeacherStudentEvaluations(studentEvaluations.rows, selectedCourseId),
        [studentEvaluations.rows, selectedCourseId],
    );

    const openNote = (note: StudentNote | null) => {
        // Efface l'erreur d'une saisie précédente
        studentNotes.save.reset();
        studentNotes.remove.reset();
        setView({ name: "editor", note });
    };
    const closeEditor = () => setView({ name: "notes" });
    const editorError = studentNotes.save.error ?? studentNotes.remove.error;

    return (
        <div className="flex h-full flex-col overflow-y-auto">
            {view.name === "editor" ? (
                <StudentNoteEditor
                    key={view.note?.id ?? "new"}
                    note={view.note}
                    isSaving={studentNotes.save.isPending}
                    isRemoving={studentNotes.remove.isPending}
                    error={editorError?.message ?? null}
                    onSave={(content) =>
                        studentNotes.save.mutate(
                            { noteId: view.note?.id ?? null, content },
                            { onSuccess: closeEditor },
                        )
                    }
                    onRemove={(noteId) =>
                        studentNotes.remove.mutate(noteId, { onSuccess: closeEditor })
                    }
                    onClose={closeEditor}
                />
            ) : view.name === "notes" ? (
                <StudentNotesSection
                    notes={studentNotes.notes}
                    isPending={studentNotes.isPending}
                    error={studentNotes.error}
                    onRetry={() => void studentNotes.refetch()}
                    onBack={() => setView({ name: "contact" })}
                    onOpenNote={openNote}
                />
            ) : view.name === "contact" || !selectedCourseId ? (
                <StudentContactView
                    enrollment={enrollment}
                    courses={teacherCourses.courses}
                    selectedCourseId={selectedCourseId}
                    onSelectCourse={setStoredCourseId}
                    isCoursesPending={teacherCourses.isPending}
                    coursesError={teacherCourses.error}
                    onRetryCourses={() => void teacherCourses.refetch()}
                    attendanceRate={attendance.rate}
                    hasAttendanceAlert={
                        attendance.isAbsentee || attendance.hasConsecutiveAbsences
                    }
                    isAttendancePending={studentAttendance.isPending}
                    attendanceError={studentAttendance.error}
                    onOpenAttendance={() => setView({ name: "attendance" })}
                    evaluationAverage={evaluationSummary.average}
                    isAverageBelowPassing={evaluationSummary.isBelow}
                    isEvaluationsPending={studentEvaluations.isPending}
                    evaluationsError={studentEvaluations.error}
                    onOpenEvaluations={() => setView({ name: "evaluations" })}
                    lastNoteDate={studentNotes.notes[0]?.createdAt ?? null}
                    isNotesPending={studentNotes.isPending}
                    notesError={studentNotes.error}
                    onOpenNotes={() => setView({ name: "notes" })}
                />
            ) : view.name === "evaluations" ? (
                <StudentEvaluationsSection
                    summary={evaluationSummary}
                    isPending={studentEvaluations.isPending}
                    error={studentEvaluations.error}
                    onRetry={() => void studentEvaluations.refetch()}
                    onBack={() => setView({ name: "contact" })}
                />
            ) : (
                <StudentAttendanceSection
                    attendance={attendance}
                    isPending={studentAttendance.isPending}
                    error={studentAttendance.error}
                    onRetry={() => void studentAttendance.refetch()}
                    onBack={() => setView({ name: "contact" })}
                />
            )}
        </div>
    );
}
