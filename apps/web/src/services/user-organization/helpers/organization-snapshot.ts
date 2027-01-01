import type { Organization } from "@attendancy/user";

type ProfileRow = { id: string; orgId: string };

export type OrganizationMembershipRow = {
  isResponsable: boolean;
  organization: {
    id: string;
    name: string;
    slug: string | null;
    logo: string | null;
    type: NonNullable<Organization["type"]>;
  };
  user: {
    teacher: ProfileRow[];
    student: ProfileRow[];
    parent: ProfileRow[];
    direction: ProfileRow[];
  };
};

/** Adhésion lue en base -> `Organization` du contrat d'accès, profils rattachés par `orgId`. */
export function buildOrganizationSnapshot({
  isResponsable,
  organization,
  user,
}: OrganizationMembershipRow): Organization {
  const { id, name, slug, logo, type } = organization;
  const profileId = (rows: ProfileRow[]) => rows.find((row) => row.orgId === id)?.id;

  return {
    id,
    name,
    slug: slug ?? undefined,
    logo: logo ?? undefined,
    type,
    responsable: isResponsable,
    teacherId: profileId(user.teacher),
    studentId: profileId(user.student),
    parentId: profileId(user.parent),
    directionId: profileId(user.direction),
  };
}
