// src/services/organization/__tests__/set-member-status-action.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { setMemberStatusMock, revokeMock } = vi.hoisted(() => ({
  setMemberStatusMock: vi.fn(),
  revokeMock: vi.fn(),
}));

vi.mock("@/services/auth", () => ({
  authAccess: async () => ({ data: { user: { id: "admin-1" }, orgId: "org-1" } }),
}));
vi.mock("../database", () => ({ setMemberStatusWithAudit: setMemberStatusMock }));
vi.mock("@/modules/user/access", () => ({
  revokeActiveOrganizationAccess: revokeMock,
  setUserAccess: vi.fn(),
}));
vi.mock("@/modules/user", () => ({ getUserInfo: vi.fn(), getRoleProfileKey: vi.fn() }));
vi.mock("@/modules/auth/persmission/autorization", () => ({ getAuthorization: vi.fn() }));
vi.mock("@/services/audit", () => ({ logAuditAsync: vi.fn() }));
vi.mock("@/services/user-organization/server", () => ({ getOrganizationSnapshot: vi.fn() }));

import { setMemberStatusAction } from "../actions/organization.mutations";

const member = { userId: "u-1", role: "TEACHER" } as const;

describe("setMemberStatusAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMemberStatusMock.mockResolvedValue({ userId: "u-1" });
    revokeMock.mockResolvedValue(undefined);
  });

  it("coupe l'accès après une désactivation", async () => {
    await setMemberStatusAction({ ...member, status: "INACTIVE" });

    expect(revokeMock).toHaveBeenCalledWith({ userId: "u-1", orgId: "org-1" });
  });

  it("n'écrit aucun accès à la réactivation", async () => {
    await setMemberStatusAction({ ...member, status: "ACTIVE" });

    expect(revokeMock).not.toHaveBeenCalled();
  });

  it("signale un accès non coupé", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    revokeMock.mockRejectedValue(new Error("refusé"));

    const result = await setMemberStatusAction({ ...member, status: "INACTIVE" });

    expect(result).toHaveProperty("error");
  });
});
