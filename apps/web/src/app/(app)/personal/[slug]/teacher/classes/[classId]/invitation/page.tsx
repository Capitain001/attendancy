// src/app/(app)/personal/[slug]/teacher/classes/[classId]/invitation/page.tsx
import { notFound } from "next/navigation";

import { TClassRosterScreen } from "@/components/users/list/TClassRosterScreen";
import { personal } from "@/modules/personal/paths";
import { getClassAction } from "@/services/class";

export default async function CourseInvitationPage({
  params,
}: {
  params: Promise<{ slug: string; classId: string }>;
}) {
  const { slug, classId } = await params;

  const classResult = await getClassAction({ classId });
  const classData = "data" in classResult ? classResult.data : null;
  if (!classData) notFound();

  return (
    <TClassRosterScreen
      classId={classId}
      classLabel={classData.name}
      backHref={`${personal.classes(slug)}/${classId}`}
    />
  );
}
