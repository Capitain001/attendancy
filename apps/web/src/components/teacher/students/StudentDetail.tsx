// src/components/teacher/students/StudentDetail.tsx
"use client";

import { useState } from "react";

import type { getStudentsEnrollmentsAction } from "@/services/student-enrollment";
import { useTeacherStudentAttendance } from "@/hooks/data/attendances/use-teacher-student-attendance";
import { useTeacherClassCourses } from "@/hooks/data/courses/use-teacher-class-courses";
import { buildTeacherStudentAttendance } from "@/services/attendance/helpers/teacher-student-attendance";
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
    const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
    const teacherCourses = useTeacherClassCourses(classId);
    const studentAttendance = useTeacherStudentAttendance(enrollment.student.id, classId);
    const attendance = buildTeacherStudentAttendance(
        studentAttendance.rows,
        teacherCourses.courses,
        selectedCourseId,
    );

    return (
        <div className="flex h-full flex-col overflow-y-auto">
            {view === "contact" ? (
                <StudentContactView
                    enrollment={enrollment}
                    courses={teacherCourses.courses}
                    selectedCourseId={selectedCourseId}
                    onSelectCourse={setSelectedCourseId}
                    attendanceRate={attendance.rate}
                    onOpenAttendance={() => setView("attendance")}
                />
            ) : (
                <StudentAttendanceSection
                    attendance={attendance}
                    isPending={teacherCourses.isPending || studentAttendance.isPending}
                    error={teacherCourses.error ?? studentAttendance.error}
                    onRetry={() => {
                        void teacherCourses.refetch();
                        void studentAttendance.refetch();
                    }}
                    onBack={() => setView("contact")}
                />
            )}
        </div>
    );
}
