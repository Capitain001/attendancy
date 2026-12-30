// src/services/session/__tests__/session-access.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authAccessMock,
  scheduleFindFirstMock,
  startSessionMock,
  createSessionTokenMock,
  invalidateEventMock,
} = vi.hoisted(() => ({
  authAccessMock: vi.fn(),
  scheduleFindFirstMock: vi.fn(),
  startSessionMock: vi.fn(),
  createSessionTokenMock: vi.fn(),
  invalidateEventMock: vi.fn(),
}));

vi.mock("@/services/auth", () => ({
  authAccess: authAccessMock,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    schedule: {
      findFirst: scheduleFindFirstMock,
    },
  },
}));

vi.mock("@/cache/server/graph", () => ({
  invalidateEvent: invalidateEventMock,
}));

vi.mock("@/services/notification/server", () => ({
  getAttendanceStatusMessage: vi.fn(),
  sendPushNotificationById: vi.fn(),
}));

vi.mock("@/services/student", () => ({
  getCurrentStudentId: vi.fn(),
}));

vi.mock("../database/session.mutations", () => ({
  startSession: startSessionMock,
  finalizeSession: vi.fn(),
}));

vi.mock("../database/token.mutations", () => ({
  createSessionToken: createSessionTokenMock,
  recordStudentAttendance: vi.fn(),
  validateSessionToken: vi.fn(),
}));

import { AppError } from "@/utils/server/error";
import { ERROR_CODES } from "@/config";
import { assertScheduleAccess } from "../database/session.guard";
import { startSessionAction } from "../actions/session.mutations";
import { generateTokenAction } from "../actions/token.actions";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const TEACHER_ID = "22222222-2222-4222-8222-222222222222";
const SCHEDULE_ID = "33333333-3333-4333-8333-333333333333";
const SESSION_ID = "44444444-4444-4444-8444-444444444444";

describe("assertScheduleAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("impose deletedAt: null et réussit quand la séance existe", async () => {
    scheduleFindFirstMock.mockResolvedValue({ id: SCHEDULE_ID });

    await expect(
      assertScheduleAccess({ id: SCHEDULE_ID, orgId: ORG_ID, teacherId: TEACHER_ID }),
    ).resolves.toBeUndefined();

    expect(scheduleFindFirstMock).toHaveBeenCalledWith({
      where: { id: SCHEDULE_ID, orgId: ORG_ID, teacherId: TEACHER_ID, deletedAt: null },
      select: { id: true },
    });
  });

  it("lève AppError NOT_FOUND si aucune séance ne correspond", async () => {
    scheduleFindFirstMock.mockResolvedValue(null);

    const err = await assertScheduleAccess({
      id: SCHEDULE_ID,
      orgId: ORG_ID,
      teacherId: TEACHER_ID,
    }).catch((e) => e);

    expect(err).toBeInstanceOf(AppError);
    expect(err.message).toBe("Séance introuvable.");
    expect(err.code).toBe(ERROR_CODES.NOT_FOUND);
  });
});

describe("startSessionAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refuse si le profil enseignant est absent du token", async () => {
    authAccessMock.mockResolvedValue({
      data: { orgId: ORG_ID, user: { id: "u-1", role: "TEACHER", organization: {} } },
    });

    const res = await startSessionAction({ scheduleId: SCHEDULE_ID, coords: null });

    expect(res).toEqual({ error: "Profil enseignant introuvable." });
    expect(scheduleFindFirstMock).not.toHaveBeenCalled();
    expect(startSessionMock).not.toHaveBeenCalled();
  });

  it("bloque le démarrage si la séance n'appartient pas au prof ou à l'org", async () => {
    authAccessMock.mockResolvedValue({
      data: {
        orgId: ORG_ID,
        user: { id: "u-1", role: "TEACHER", organization: { teacherId: TEACHER_ID } },
      },
    });
    scheduleFindFirstMock.mockResolvedValue(null);

    const res = await startSessionAction({ scheduleId: SCHEDULE_ID, coords: null });

    expect(scheduleFindFirstMock).toHaveBeenCalledWith({
      where: { id: SCHEDULE_ID, orgId: ORG_ID, teacherId: TEACHER_ID, deletedAt: null },
      select: { id: true },
    });
    expect(res).toEqual({ error: "Séance introuvable.", code: ERROR_CODES.NOT_FOUND });
    expect(startSessionMock).not.toHaveBeenCalled();
    expect(invalidateEventMock).not.toHaveBeenCalled();
  });

  it("démarre la séance et invalide SESSION_STARTED quand l'accès est validé", async () => {
    const started = {
      sessionId: SESSION_ID,
      checkIn: new Date(),
      isLate: false,
      locationId: null,
      checkInMethod: "ADMIN_OVERRIDE",
    };
    authAccessMock.mockResolvedValue({
      data: {
        orgId: ORG_ID,
        user: { id: "u-1", role: "TEACHER", organization: { teacherId: TEACHER_ID } },
      },
    });
    scheduleFindFirstMock.mockResolvedValue({ id: SCHEDULE_ID });
    startSessionMock.mockResolvedValue(started);

    const res = await startSessionAction({ scheduleId: SCHEDULE_ID, coords: null });

    expect(startSessionMock).toHaveBeenCalledWith(SCHEDULE_ID, null);
    expect(invalidateEventMock).toHaveBeenCalledWith("SESSION_STARTED", ORG_ID);
    expect(res).toEqual({ data: started });
  });
});

describe("generateTokenAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("scope par teacherId pour un TEACHER et bloque si la séance ne lui appartient pas", async () => {
    authAccessMock.mockResolvedValue({
      data: {
        orgId: ORG_ID,
        user: { id: "u-1", role: "TEACHER", organization: { teacherId: TEACHER_ID } },
      },
    });
    scheduleFindFirstMock.mockResolvedValue(null);

    const res = await generateTokenAction(SESSION_ID);

    expect(scheduleFindFirstMock).toHaveBeenCalledWith({
      where: {
        orgId: ORG_ID,
        session: { is: { id: SESSION_ID } },
        teacherId: TEACHER_ID,
        deletedAt: null,
      },
      select: { id: true },
    });
    expect(res).toEqual({ error: "Séance introuvable.", code: ERROR_CODES.NOT_FOUND });
    expect(createSessionTokenMock).not.toHaveBeenCalled();
  });

  it("autorise DIRECTION (sans teacherId) sur toute séance de l'org", async () => {
    const token = { token: "tok-123", expiresAt: new Date() };
    authAccessMock.mockResolvedValue({
      data: {
        orgId: ORG_ID,
        user: { id: "u-dir", role: "DIRECTION", organization: {} },
      },
    });
    scheduleFindFirstMock.mockResolvedValue({ id: SCHEDULE_ID });
    createSessionTokenMock.mockResolvedValue(token);

    const res = await generateTokenAction(SESSION_ID);

    expect(scheduleFindFirstMock).toHaveBeenCalledWith({
      where: {
        orgId: ORG_ID,
        session: { is: { id: SESSION_ID } },
        deletedAt: null,
      },
      select: { id: true },
    });
    expect(createSessionTokenMock).toHaveBeenCalledWith(SESSION_ID);
    expect(res).toEqual({ data: token });
  });
});
