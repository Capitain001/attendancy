// src/services/grade/__tests__/access.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { authAccessMock, isCourseTeacherMock, upsertGradesMock } = vi.hoisted(() => ({
  authAccessMock: vi.fn(),
  isCourseTeacherMock: vi.fn(),
  upsertGradesMock: vi.fn(),
}));

vi.mock("@/services/auth", () => ({
  authAccess: authAccessMock,
  getAuthorization: (user: { role: string }, roles: string[]) => ({
    error: roles.includes(user.role) ? null : "Non autorisé",
  }),
}));
vi.mock("@/services/course/server", () => ({ isCourseInOrg: vi.fn() }));
vi.mock("@/services/course-teacher/server", () => ({ isCourseTeacher: isCourseTeacherMock }));
vi.mock("@/services/audit", () => ({ logAuditAsync: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/services/evaluation/database", () => ({
  getEvaluation: vi.fn().mockResolvedValue({ courseId: "course-1", maxScore: 20 }),
}));
vi.mock("../database", () => ({ upsertGrades: upsertGradesMock }));

import { upsertGradesAction } from "../actions/grade.mutations";

describe("accès à la saisie", () => {
  beforeEach(() => vi.clearAllMocks());

  it("exige un rôle et refuse un enseignant non affecté au cours", async () => {
    authAccessMock.mockResolvedValue({
      data: { orgId: "org-1", user: { id: "u-1", role: "TEACHER", organization: { teacherId: "t-1" } } },
    });
    isCourseTeacherMock.mockResolvedValue(false);

    const res = await upsertGradesAction({
      evaluationId: "55555555-5555-4555-8555-555555555555",
      data: { grades: [] },
    });

    expect(authAccessMock).toHaveBeenCalledWith({ requiredRole: ["TEACHER", "DIRECTION", "ADMIN"] });
    expect("error" in res).toBe(true);
    expect(upsertGradesMock).not.toHaveBeenCalled();
  });
});
