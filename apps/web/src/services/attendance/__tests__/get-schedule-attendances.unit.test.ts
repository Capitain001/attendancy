// src/services/attendance/__tests__/get-schedule-attendances.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { authAccessMock, findManyMock } = vi.hoisted(() => ({
  authAccessMock: vi.fn(),
  findManyMock: vi.fn(),
}));

// getAuthorization distingue la direction de l'enseignant
vi.mock("@/services/auth", () => ({
  authAccess: authAccessMock,
  getAuthorization: (user: { role: string }, role: string) => ({
    error: user.role === role ? null : "Non autorisé",
  }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { attendance: { findMany: findManyMock } },
}));

import { getScheduleAttendancesAction } from "../actions/attendance.queries";

const asUser = (role: string, organization: { teacherId?: string } = {}) =>
  authAccessMock.mockResolvedValue({ data: { orgId: "org-1", user: { role, organization } } });

describe("getScheduleAttendancesAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findManyMock.mockResolvedValue([]);
  });

  it("limite l'enseignant à ses séances dans son organisation", async () => {
    asUser("TEACHER", { teacherId: "teacher-1" });
    await getScheduleAttendancesAction({ scheduleId: "s-1" });
    expect(findManyMock.mock.calls[0][0].where).toEqual({
      scheduleId: "s-1",
      orgId: "org-1",
      schedule: { orgId: "org-1", teacherId: "teacher-1" },
    });
  });

  it("limite la direction à son organisation", async () => {
    asUser("DIRECTION");
    await getScheduleAttendancesAction({ scheduleId: "s-1" });
    expect(findManyMock.mock.calls[0][0].where.schedule).toEqual({ orgId: "org-1" });
  });

  it("refuse un enseignant sans profil, sans lire la base", async () => {
    asUser("TEACHER");
    const res = await getScheduleAttendancesAction({ scheduleId: "s-1" });
    expect("error" in res).toBe(true);
    expect(findManyMock).not.toHaveBeenCalled();
  });
});
