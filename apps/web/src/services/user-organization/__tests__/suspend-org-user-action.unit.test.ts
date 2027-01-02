// src/services/user-organization/__tests__/suspend-org-user-action.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { suspendOrgUserMock, revokeMock, logAuditMock } = vi.hoisted(() => ({
  suspendOrgUserMock: vi.fn(),
  revokeMock: vi.fn(),
  logAuditMock: vi.fn(),
}));

vi.mock("@/services/auth", () => ({
  authAccess: async () => ({ data: { user: { id: "admin-1" }, orgId: "org-1" } }),
}));
vi.mock("../database", () => ({
  suspendOrgUser: suspendOrgUserMock,
  activateOrgUser: vi.fn(),
  reintegrateUserOrganization: vi.fn(),
}));
vi.mock("@/modules/user/access", () => ({ revokeActiveOrganizationAccess: revokeMock }));
vi.mock("@/services/audit", () => ({ logAuditAsync: logAuditMock }));

import { suspendOrgUserAction } from "../actions/user-organization.mutations";

const USER_ID = "11111111-1111-4111-8111-111111111111";

describe("suspendOrgUserAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    suspendOrgUserMock.mockResolvedValue({ status: "SUSPENDED" });
    revokeMock.mockResolvedValue(undefined);
  });

  it("coupe l'accès à l'organisation après la suspension", async () => {
    const result = await suspendOrgUserAction({ userId: USER_ID });

    expect(result).toEqual({ data: { status: "SUSPENDED" } });
    expect(revokeMock).toHaveBeenCalledWith({ userId: USER_ID, orgId: "org-1" });
  });

  it("signale un accès non coupé, la suspension restant auditée", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    revokeMock.mockRejectedValue(new Error("refusé"));

    const result = await suspendOrgUserAction({ userId: USER_ID });

    expect(result).toHaveProperty("error");
    expect(logAuditMock).toHaveBeenCalled();
  });

  it("ne coupe rien si la suspension échoue", async () => {
    suspendOrgUserMock.mockRejectedValue(new Error("introuvable"));

    await suspendOrgUserAction({ userId: USER_ID });

    expect(revokeMock).not.toHaveBeenCalled();
  });
});
