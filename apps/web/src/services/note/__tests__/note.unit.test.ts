// src/services/note/__tests__/note.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { authAccessMock, noteMock, isStudentInOrgMock } = vi.hoisted(() => ({
  authAccessMock: vi.fn(),
  noteMock: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  isStudentInOrgMock: vi.fn(),
}));

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/cache/server/graph", () => ({ invalidateEvent: vi.fn() }));
vi.mock("@/services/auth", () => ({ authAccess: authAccessMock }));
vi.mock("@/services/student/server", () => ({ isStudentInOrg: isStudentInOrgMock }));
vi.mock("@/utils/server/audit", () => ({ logAuditAsync: vi.fn() }));
vi.mock("@/utils/server/prisma", () => ({ tryConstraint: <T>(p: T) => p }));
vi.mock("@/lib/prisma", () => ({ prisma: { note: noteMock } }));

import { createNoteAction, updateNoteAction } from "../actions/note.mutations";
import { getResourceNotesAction } from "../actions/note.queries";

const STUDENT = "33333333-3333-4333-8333-333333333333";
const NOTE = "55555555-5555-4555-8555-555555555555";

describe("notes : confidentialité", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authAccessMock.mockResolvedValue({ data: { orgId: "org-1", user: { id: "user-1" } } });
    noteMock.findMany.mockResolvedValue([]);
  });

  it("ne lit que les notes de l'auteur, hors corbeille", async () => {
    await getResourceNotesAction({ resourceType: "STUDENT", targetId: STUDENT });
    expect(noteMock.findMany.mock.calls[0][0].where).toEqual({
      orgId: "org-1",
      userId: "user-1",
      resourceType: "STUDENT",
      targetId: STUDENT,
      deletedAt: null,
    });
  });

  it("ne modifie que la note de l'auteur", async () => {
    await updateNoteAction({ noteId: NOTE, data: { content: "Vu" } });
    expect(noteMock.update.mock.calls[0][0].where).toEqual({
      id: NOTE,
      orgId: "org-1",
      userId: "user-1",
      deletedAt: null,
    });
  });

  it("refuse un étudiant d'une autre organisation", async () => {
    isStudentInOrgMock.mockResolvedValue(false);
    const res = await createNoteAction({ resourceType: "STUDENT", targetId: STUDENT, content: "Vu" });
    expect("error" in res).toBe(true);
    expect(noteMock.create).not.toHaveBeenCalled();
  });
});
