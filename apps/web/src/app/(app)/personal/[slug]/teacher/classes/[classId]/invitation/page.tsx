// src/app/(app)/personal/[slug]/teacher/classes/[classId]/invitation/page.tsx
// apps/web/src/app/(app)/personal/[slug]/teacher/classes/[id]/invitation/page.tsx
import { notFound } from "next/navigation";

import { TClassInvitationScreen } from "@/components/users/list/TClassInvitationScreen";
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
    <TClassInvitationScreen
      classId={classId}
      classLabel={classData.name}
      slug={slug}
    />
  );
}
