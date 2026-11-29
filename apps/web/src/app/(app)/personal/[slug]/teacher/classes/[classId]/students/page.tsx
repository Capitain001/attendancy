// src/app/(app)/personal/[slug]/teacher/classes/[classId]/students/page.tsx
import type { Metadata } from "next";
import { connection } from "next/server";
  import { personal } from "@/modules/personal/paths";
import { getStudentsEnrollmentsAction } from "@/services/student-enrollment";
import { TClassStudentsScreen } from "@/components/teacher/screens/TClassStudentsScreen";

export const metadata: Metadata = {
  title: "Étudiants de la classe | Attendancy",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ slug: string; classId: string }>;
}

export default async function ClassStudentsPage({ params }: PageProps) {
  await connection();
  const { slug, classId } = await params;

  const res = await getStudentsEnrollmentsAction({ classId });
  const invitationHref = `${personal.classes(slug)}/${classId}/invitation`;

  if ("error" in res) {
    return (
      <TClassStudentsScreen
        enrollments={[]}
        invitationHref={invitationHref}
        loadError
      />
    );
  }

  return (
    <TClassStudentsScreen
      enrollments={res.data ?? []}
      invitationHref={invitationHref}
    />
  );
}
