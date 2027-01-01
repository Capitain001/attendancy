import type { Organization } from "@attendancy/user";

type ProfileRow = { id: string };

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

/** Adhésion lue en base -> `Organization` du contrat d'accès. Les profils sont déjà filtrés par la requête. */
export function buildOrganizationSnapshot({
  isResponsable,
  organization,
  user,
}: OrganizationMembershipRow): Organization {
  const { id, name, slug, logo, type } = organization;
  return {
    id,
    name,
    slug: slug ?? undefined,
    logo: logo ?? undefined,
    type,
    responsable: isResponsable,
    teacherId: user.teacher[0]?.id,
    studentId: user.student[0]?.id,
    parentId: user.parent[0]?.id,
    directionId: user.direction[0]?.id,
  };
}
