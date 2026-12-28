// src/services/course-teacher/__tests__/get-teacher-courses.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { authAccessMock, getTeacherCoursesMock } = vi.hoisted(() => ({
  authAccessMock: vi.fn(),
  getTeacherCoursesMock: vi.fn(),
}));

vi.mock("@/services/auth", () => ({
  authAccess: authAccessMock,
}));

vi.mock("../database", () => ({
  getCourseTeachers: vi.fn(),
  getCourseTeachersIds: vi.fn(),
  getTeacherCourses: getTeacherCoursesMock,
}));

import { getTeacherCoursesAction } from "../actions/course-teacher.queries";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const CLASS_ID = "22222222-2222-4222-8222-222222222222";
const TEACHER_1_ID = "33333333-3333-4333-8333-333333333333";
const TEACHER_2_ID = "44444444-4444-4444-8444-444444444444";

describe("getTeacherCoursesAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTeacherCoursesMock.mockResolvedValue([]);
  });

  it("déduit teacherId du token (rôle TEACHER) et transmet classId optionnel", async () => {
    const authResult = {
      data: {
        orgId: ORG_ID,
        user: { id: "u-1", role: "TEACHER", organization: { teacherId: TEACHER_1_ID } },
      },
    };
    authAccessMock.mockResolvedValue(authResult);

    const res = await getTeacherCoursesAction({ classId: CLASS_ID });

    expect(authAccessMock).toHaveBeenCalledWith({ requiredRole: "TEACHER" });
    expect(getTeacherCoursesMock).toHaveBeenCalledWith(TEACHER_1_ID, ORG_ID, {
      classId: CLASS_ID,
    });
    expect(res).toEqual({ data: [] });
  });

  it("bloque un enseignant qui demande les cours d'un autre enseignant", async () => {
    authAccessMock
      .mockResolvedValueOnce({
        data: {
          orgId: ORG_ID,
          user: { id: "u-1", role: "TEACHER", organization: { teacherId: TEACHER_1_ID } },
        },
      })
      .mockResolvedValueOnce({ error: "Accès refusé" });

    const res = await getTeacherCoursesAction({ teacherId: TEACHER_2_ID });

    expect(authAccessMock).toHaveBeenLastCalledWith({ requiredRole: ["DIRECTION", "ADMIN"] });
    expect(res).toEqual({ error: "Accès refusé" });
    expect(getTeacherCoursesMock).not.toHaveBeenCalled();
  });

  it("autorise DIRECTION/ADMIN à lire les cours d'un autre enseignant", async () => {
    const dirAuth = {
      data: {
        orgId: ORG_ID,
        user: { id: "u-dir", role: "DIRECTION", organization: {} },
      },
    };
    authAccessMock.mockResolvedValue(dirAuth);

    const res = await getTeacherCoursesAction({ teacherId: TEACHER_2_ID });

    expect(authAccessMock).toHaveBeenLastCalledWith({ requiredRole: ["DIRECTION", "ADMIN"] });
    expect(getTeacherCoursesMock).toHaveBeenCalledWith(TEACHER_2_ID, ORG_ID, {
      classId: undefined,
    });
    expect(res).toEqual({ data: [] });
  });

  it("rejette un classId invalide avant tout appel auth/DB", async () => {
    const res = await getTeacherCoursesAction({ classId: "not-a-uuid" });

    expect("error" in res).toBe(true);
    expect(authAccessMock).not.toHaveBeenCalled();
    expect(getTeacherCoursesMock).not.toHaveBeenCalled();
  });
});
