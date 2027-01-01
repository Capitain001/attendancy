// src/services/admission/__tests__/access.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUserAccessMock, updateUserAccessMock } = vi.hoisted(() => ({
  getUserAccessMock: vi.fn(),
  updateUserAccessMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/modules/user/access", () => ({
  getUserAccess: getUserAccessMock,
  updateUserAccess: updateUserAccessMock,
}));

import { grantStudentOrgAccess } from "../access";

const ORG_A = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Espace Prof",
  slug: "espace-prof",
  type: "PERSONAL" as const,
  studentId: "stu-1",
};

describe("grantStudentOrgAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateUserAccessMock.mockResolvedValue(undefined);
  });

  it("initialise l'organisation active si l'élève n'en a aucune (sans tableau organizations)", async () => {
    getUserAccessMock.mockResolvedValue({ status: "NEW" });

    await grantStudentOrgAccess("u-1", ORG_A);

    expect(updateUserAccessMock).toHaveBeenCalledWith("u-1", {
      role: "STUDENT",
      organization: ORG_A,
      status: "ACTIVE",
    });
  });

  it("fusionne avec l'organisation active sans perdre les autres IDs de profil", async () => {
    getUserAccessMock.mockResolvedValue({
      role: "TEACHER",
      status: "INACTIVE",
      organization: {
        id: ORG_A.id,
        name: "Ancien nom",
        slug: "espace-prof",
        type: "PERSONAL",
        responsable: true,
        teacherId: "tch-1",
      },
    });

    await grantStudentOrgAccess("u-1", ORG_A);

    expect(updateUserAccessMock).toHaveBeenCalledWith("u-1", {
      organization: {
        id: ORG_A.id,
        name: ORG_A.name,
        slug: ORG_A.slug,
        type: "PERSONAL",
        responsable: true,
        teacherId: "tch-1",
        studentId: "stu-1",
      },
      status: "ACTIVE",
    });
  });

  it("ne touche pas aux accès si l'élève a déjà une autre organisation active", async () => {
    getUserAccessMock.mockResolvedValue({
      role: "STUDENT",
      status: "ACTIVE",
      organization: { id: "22222222-2222-4222-8222-222222222222", name: "Autre" },
    });

    await grantStudentOrgAccess("u-1", ORG_A);

    expect(updateUserAccessMock).not.toHaveBeenCalled();
  });

  it("ne force pas ACTIVE si le compte est SUSPENDED", async () => {
    getUserAccessMock.mockResolvedValue({ status: "SUSPENDED" });

    await grantStudentOrgAccess("u-1", ORG_A);

    expect(updateUserAccessMock).toHaveBeenCalledWith("u-1", {
      role: "STUDENT",
      organization: ORG_A,
    });
  });
});
