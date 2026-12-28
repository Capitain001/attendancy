// src/components/teacher/students/StudentDetail.tsx
"use client";

import { useMemo, useState } from "react";

import type { getStudentsEnrollmentsAction } from "@/services/student-enrollment";
import { useTeacherStudentAttendance } from "@/hooks/data/attendances/use-teacher-student-attendance";
import { useTeacherClassCourses } from "@/hooks/data/courses/use-teacher-class-courses";
import { useLocalStorage } from "@/hooks/utils/use-local-storage";
import { buildTeacherStudentAttendance } from "@/services/attendance/utils";
import { StudentAttendanceSection } from "./StudentAttendanceSection";
import { StudentContactView } from "./StudentContactView";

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

export function StudentDetail({
    enrollment,
    classId,
}: {
    enrollment: StudentEnrollment;
    classId: string;
}) {
    const [view, setView] = useState<"contact" | "attendance">("contact");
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

    return (
        <div className="flex h-full flex-col overflow-y-auto">
            {view === "contact" || !selectedCourseId ? (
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
                    onOpenAttendance={() => setView("attendance")}
                />
            ) : (
                <StudentAttendanceSection
                    attendance={attendance}
                    isPending={studentAttendance.isPending}
                    error={studentAttendance.error}
                    onRetry={() => void studentAttendance.refetch()}
                    onBack={() => setView("contact")}
                />
            )}
        </div>
    );
}
