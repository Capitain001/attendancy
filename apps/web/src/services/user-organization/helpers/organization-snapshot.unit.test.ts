import { describe, expect, it } from "vitest";
import { buildOrganizationSnapshot, type OrganizationMembershipRow } from "./organization-snapshot";

const row: OrganizationMembershipRow = {
  isResponsable: false,
  organization: { id: "org-1", name: "Lycée", slug: null, logo: null, type: "INSTITUTION" },
  user: {
    teacher: [
      { id: "teacher-other", orgId: "org-2" },
      { id: "teacher-1", orgId: "org-1" },
    ],
    student: [{ id: "student-other", orgId: "org-2" }],
    parent: [],
    direction: [],
  },
};

describe("buildOrganizationSnapshot", () => {
  it("rattache uniquement les profils de l'organisation", () => {
    const snapshot = buildOrganizationSnapshot(row);

    expect(snapshot.teacherId).toBe("teacher-1");
    expect(snapshot.studentId).toBeUndefined();
    expect(snapshot.parentId).toBeUndefined();
    expect(snapshot.directionId).toBeUndefined();
  });

  it("convertit slug et logo null en undefined", () => {
    const snapshot = buildOrganizationSnapshot(row);

    expect(snapshot.slug).toBeUndefined();
    expect(snapshot.logo).toBeUndefined();
  });

  it("reporte isResponsable dans responsable", () => {
    expect(buildOrganizationSnapshot(row).responsable).toBe(false);
    expect(buildOrganizationSnapshot({ ...row, isResponsable: true }).responsable).toBe(true);
  });
});
