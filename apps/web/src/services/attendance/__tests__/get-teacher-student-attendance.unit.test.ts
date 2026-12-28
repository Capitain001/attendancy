// src/services/attendance/__tests__/get-teacher-student-attendance.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { authAccessMock, attendanceFindManyMock } = vi.hoisted(() => ({
  authAccessMock: vi.fn(),
  attendanceFindManyMock: vi.fn(),
}));

vi.mock("@/services/auth", () => ({
  authAccess: authAccessMock,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    attendance: {
      findMany: attendanceFindManyMock,
    },
  },
}));

import { getTeacherStudentAttendanceAction } from "../actions/attendance.queries";
import { getStudentTeacherAttendances } from "../database/attendance.queries";
import { completedScheduleWhere } from "../database/filter";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const CLASS_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const TEACHER_ID = "44444444-4444-4444-8444-444444444444";

describe("getTeacherStudentAttendanceAction & getStudentTeacherAttendances", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    attendanceFindManyMock.mockResolvedValue([]);
  });

  it("impose le rôle TEACHER et déduit teacherId + orgId du token", async () => {
    authAccessMock.mockResolvedValue({
      data: {
        orgId: ORG_ID,
        user: { id: "u-1", role: "TEACHER", organization: { teacherId: TEACHER_ID } },
      },
    });

    const res = await getTeacherStudentAttendanceAction({
      studentId: STUDENT_ID,
      classId: CLASS_ID,
    });

    expect(authAccessMock).toHaveBeenCalledWith({ requiredRole: "TEACHER" });
    expect("data" in res).toBe(true);
    expect(attendanceFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          studentId: STUDENT_ID,
          schedule: {
            orgId: ORG_ID,
            classId: CLASS_ID,
            teacherId: TEACHER_ID,
            ...completedScheduleWhere,
          },
        },
        orderBy: { schedule: { startTime: "desc" } },
      }),
    );
  });

  it("refuse si l'utilisateur n'a pas le rôle TEACHER", async () => {
    authAccessMock.mockResolvedValue({ error: "Accès refusé" });

    const res = await getTeacherStudentAttendanceAction({
      studentId: STUDENT_ID,
      classId: CLASS_ID,
    });

    expect(res).toEqual({ error: "Accès refusé" });
    expect(attendanceFindManyMock).not.toHaveBeenCalled();
  });

  it("refuse si aucun profil enseignant n'est présent dans le token", async () => {
    authAccessMock.mockResolvedValue({
      data: { orgId: ORG_ID, user: { id: "u-1", role: "TEACHER", organization: {} } },
    });

    const res = await getTeacherStudentAttendanceAction({
      studentId: STUDENT_ID,
      classId: CLASS_ID,
    });

    expect("error" in res).toBe(true);
    expect(attendanceFindManyMock).not.toHaveBeenCalled();
  });

  it("exclut les séances non validées (completedScheduleWhere) et limite justifications à take: 1", async () => {
    await getStudentTeacherAttendances({
      studentId: STUDENT_ID,
      classId: CLASS_ID,
      orgId: ORG_ID,
      teacherId: TEACHER_ID,
    });

    expect(attendanceFindManyMock).toHaveBeenCalledWith({
      where: {
        studentId: STUDENT_ID,
        schedule: {
          orgId: ORG_ID,
          classId: CLASS_ID,
          teacherId: TEACHER_ID,
          deletedAt: null,
          session: { is: { status: "COMPLETED", attendanceValidatedAt: { not: null } } },
        },
      },
      select: {
        id: true,
        status: true,
        schedule: {
          select: {
            courseId: true,
            startTime: true,
            justifications: {
              where: { studentId: STUDENT_ID, status: "APPROVED" },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
      orderBy: { schedule: { startTime: "desc" } },
    });
  });
});
