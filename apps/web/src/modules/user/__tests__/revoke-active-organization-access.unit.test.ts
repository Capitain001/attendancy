// src/modules/user/__tests__/revoke-active-organization-access.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUserByIdMock, updateUserByIdMock, onUserUpdateMock } = vi.hoisted(() => ({
  getUserByIdMock: vi.fn(),
  updateUserByIdMock: vi.fn(),
  onUserUpdateMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({ auth: { admin: { updateUserById: updateUserByIdMock } } }),
  createAdminClient: async () => ({ auth: { admin: { getUserById: getUserByIdMock } } }),
}));

vi.mock("@/services/user-organization/server", () => ({ getOrganizationSnapshot: vi.fn() }));
vi.mock("../userInfo", () => ({ getUserInfo: vi.fn() }));
vi.mock("../cache/operations", () => ({ CacheInvalidation: { onUserUpdate: onUserUpdateMock } }));

import { revokeActiveOrganizationAccess } from "../access";

function givenActiveOrganization(id?: string) {
  getUserByIdMock.mockResolvedValue({
    data: { user: { app_metadata: id ? { organization: { id } } : {} } },
    error: null,
  });
}

describe("revokeActiveOrganizationAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateUserByIdMock.mockResolvedValue({ error: null });
  });

  it("retire l'organisation active et invalide le cache, sans toucher au statut", async () => {
    givenActiveOrganization("org-1");

    await revokeActiveOrganizationAccess({ userId: "u-1", orgId: "org-1" });

    expect(updateUserByIdMock).toHaveBeenCalledWith("u-1", { app_metadata: { organization: null } });
    expect(onUserUpdateMock).toHaveBeenCalledWith("u-1");
  });

  it.each([["org-2"], [undefined]])("n'écrit rien si l'organisation active est %s", async (activeId) => {
    givenActiveOrganization(activeId);

    await revokeActiveOrganizationAccess({ userId: "u-1", orgId: "org-1" });

    expect(updateUserByIdMock).not.toHaveBeenCalled();
  });

  it("rejette si l'écriture échoue", async () => {
    givenActiveOrganization("org-1");
    updateUserByIdMock.mockResolvedValue({ error: new Error("refusé") });

    await expect(revokeActiveOrganizationAccess({ userId: "u-1", orgId: "org-1" })).rejects.toThrow("refusé");
  });
});
