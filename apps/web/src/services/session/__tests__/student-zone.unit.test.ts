import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  schedule: { findUnique: vi.fn() },
  attendance: { findUnique: vi.fn(), create: vi.fn() },
  $queryRaw: vi.fn(),
}));
const expected = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/config/url", () => ({ buildSessionUrl: () => "" }));
vi.mock("@/services/attendance/database/attendance.queries", () => ({ getExpectedAttendees: expected }));

import { recordStudentAttendance } from "../database/token.mutations";

const coords = { lat: 6.13, lng: 1.22 };
const record = (position?: typeof coords) => recordStudentAttendance("s", "etu", "org", position);
const room = (location: { id: string; active: boolean } | null) =>
  db.schedule.findUnique.mockResolvedValue({ room: { location } });

describe("recordStudentAttendance : zone de la salle", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    expected.mockResolvedValue([{ studentId: "etu", enrollmentId: "ins", userId: "u" }]);
    db.attendance.findUnique.mockResolvedValue(null);
    db.attendance.create.mockResolvedValue({ id: "a", status: "PENDING" });
    room({ id: "lieu", active: true });
  });

  it("enregistre dans la zone", async () => {
    db.$queryRaw.mockResolvedValue([{ is_within: true }]);
    await expect(record(coords)).resolves.toEqual({ id: "a", status: "PENDING", alreadyRecorded: false });
  });

  it("refuse hors zone", async () => {
    db.$queryRaw.mockResolvedValue([{ is_within: false }]);
    await expect(record(coords)).rejects.toThrow("hors de la zone");
    expect(db.attendance.create).not.toHaveBeenCalled();
  });

  it("exige la position quand le lieu est actif", async () => {
    await expect(record()).rejects.toThrow("Position requise");
    expect(db.attendance.create).not.toHaveBeenCalled();
  });

  it.each([["lieu inactif", { id: "lieu", active: false }], ["salle sans lieu", null]])(
    "ne bloque pas : %s",
    async (_cas, location) => {
      room(location);
      await expect(record()).resolves.toMatchObject({ status: "PENDING" });
      expect(db.$queryRaw).not.toHaveBeenCalled();
    },
  );

  it("refuse un étudiant non attendu (autre groupe)", async () => {
    expected.mockResolvedValue([]);
    await expect(record(coords)).rejects.toThrow("pas attendu");
  });

  it("ne revérifie pas un étudiant déjà enregistré", async () => {
    db.attendance.findUnique.mockResolvedValue({ id: "a", status: "PENDING" });
    await expect(record()).resolves.toMatchObject({ alreadyRecorded: true });
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });
});
