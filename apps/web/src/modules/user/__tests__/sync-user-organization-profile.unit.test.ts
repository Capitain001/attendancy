// src/modules/user/__tests__/sync-user-organization-profile.unit.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUserInfoMock, getOrganizationSnapshotMock, updateUserByIdMock, onUserUpdateMock } =
  vi.hoisted(() => ({
    getUserInfoMock: vi.fn(),
    getOrganizationSnapshotMock: vi.fn(),
    updateUserByIdMock: vi.fn(),
    onUserUpdateMock: vi.fn(),
  }));

vi.mock("server-only", () => ({}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: { admin: { updateUserById: updateUserByIdMock } },
  }),
  createAdminClient: async () => ({
    auth: { admin: { getUserById: vi.fn() } },
  }),
}));

vi.mock("@/services/user-organization/server", () => ({
  getOrganizationSnapshot: getOrganizationSnapshotMock,
}));

vi.mock("../userInfo", () => ({
  getUserInfo: getUserInfoMock,
}));

vi.mock("../cache/operations", () => ({
  CacheInvalidation: { onUserUpdate: onUserUpdateMock },
}));

import { syncUserOrganizationProfile } from "../access";

const ORG_ID = "11111111-1111-4111-8111-111111111111";

describe("syncUserOrganizationProfile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserInfoMock.mockResolvedValue({ id: "u-1" });
    updateUserByIdMock.mockResolvedValue({ error: null });
  });

  it("écrit le snapshot relu en base dans organization sans organizations", async () => {
    const snapshot = {
      id: ORG_ID,
      name: "Lycée A",
      slug: "lycee-a",
      type: "INSTITUTION",
      responsable: false,
      teacherId: "tch-1",
    };
    getOrganizationSnapshotMock.mockResolvedValue(snapshot);

    await syncUserOrganizationProfile({ orgId: ORG_ID, status: "ACTIVE" });

    expect(getOrganizationSnapshotMock).toHaveBeenCalledWith("u-1", ORG_ID);
    expect(updateUserByIdMock).toHaveBeenCalledWith("u-1", {
      app_metadata: { status: "ACTIVE", organization: snapshot },
    });
    expect(onUserUpdateMock).toHaveBeenCalledWith("u-1");
  });

  it("rejette et n'écrit rien sans adhésion ACTIVE", async () => {
    getOrganizationSnapshotMock.mockResolvedValue(null);

    await expect(syncUserOrganizationProfile({ orgId: ORG_ID, status: "ACTIVE" })).rejects.toThrow();

    expect(updateUserByIdMock).not.toHaveBeenCalled();
  });
});
