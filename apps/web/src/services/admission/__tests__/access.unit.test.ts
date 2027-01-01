// src/services/admission/__tests__/access.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUserAccessMock, updateUserAccessMock, getOrganizationSnapshotMock } = vi.hoisted(() => ({
  getUserAccessMock: vi.fn(),
  updateUserAccessMock: vi.fn(),
  getOrganizationSnapshotMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/modules/user/access", () => ({
  getUserAccess: getUserAccessMock,
  updateUserAccess: updateUserAccessMock,
}));

vi.mock("@/services/user-organization/server", () => ({
  getOrganizationSnapshot: getOrganizationSnapshotMock,
}));

import { grantStudentOrgAccess } from "../access";

const ORG_ID = "11111111-1111-4111-8111-111111111111";

// Snapshot relu en base : tous les profils de l'organisation
const SNAPSHOT = {
  id: ORG_ID,
  name: "Espace Prof",
  slug: "espace-prof",
  type: "PERSONAL" as const,
  responsable: true,
  teacherId: "tch-1",
  studentId: "stu-1",
};

describe("grantStudentOrgAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateUserAccessMock.mockResolvedValue(undefined);
    getOrganizationSnapshotMock.mockResolvedValue(SNAPSHOT);
  });

  it("initialise l'organisation active si l'élève n'en a aucune, avec tous ses profils", async () => {
    getUserAccessMock.mockResolvedValue({ status: "NEW" });

    await grantStudentOrgAccess("u-1", ORG_ID);

    expect(getOrganizationSnapshotMock).toHaveBeenCalledWith("u-1", ORG_ID);
    expect(updateUserAccessMock).toHaveBeenCalledWith("u-1", {
      role: "STUDENT",
      organization: SNAPSHOT,
      status: "ACTIVE",
    });
  });

  it("réécrit l'organisation active depuis la base", async () => {
    getUserAccessMock.mockResolvedValue({
      role: "TEACHER",
      status: "INACTIVE",
      organization: { id: ORG_ID, name: "Ancien nom" },
    });

    await grantStudentOrgAccess("u-1", ORG_ID);

    expect(updateUserAccessMock).toHaveBeenCalledWith("u-1", {
      organization: SNAPSHOT,
      status: "ACTIVE",
    });
  });

  it("ne touche pas aux accès si l'élève a déjà une autre organisation active", async () => {
    getUserAccessMock.mockResolvedValue({
      role: "STUDENT",
      status: "ACTIVE",
      organization: { id: "22222222-2222-4222-8222-222222222222", name: "Autre" },
    });

    await grantStudentOrgAccess("u-1", ORG_ID);

    expect(getOrganizationSnapshotMock).not.toHaveBeenCalled();
    expect(updateUserAccessMock).not.toHaveBeenCalled();
  });

  it("ne force pas ACTIVE si le compte est SUSPENDED", async () => {
    getUserAccessMock.mockResolvedValue({ status: "SUSPENDED" });

    await grantStudentOrgAccess("u-1", ORG_ID);

    expect(updateUserAccessMock).toHaveBeenCalledWith("u-1", {
      role: "STUDENT",
      organization: SNAPSHOT,
    });
  });

  it("rejette et n'écrit rien sans adhésion ACTIVE", async () => {
    getUserAccessMock.mockResolvedValue({ status: "ACTIVE" });
    getOrganizationSnapshotMock.mockResolvedValue(null);

    await expect(grantStudentOrgAccess("u-1", ORG_ID)).rejects.toThrow();

    expect(updateUserAccessMock).not.toHaveBeenCalled();
  });
});
