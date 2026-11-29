// src/app/(app)/personal/[slug]/teacher/classes/[classId]/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  GraduationCap,
  UserPlus,
  Users,
} from "lucide-react";

import { personal } from "@/modules/personal/paths";
import { getClassAction } from "@/services/class";

export const metadata: Metadata = {
  title: "Classe | Attendancy",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ slug: string; classId: string }>;
}

export default async function PersonalTeacherClassPage({ params }: PageProps) {
  await connection();
  const { slug, classId } = await params;
  const classResult = await getClassAction({ classId });
  const classData = "data" in classResult ? classResult.data : null;
  if (!classData) notFound();

  const studentCount = classData._count.studentEnrollments;
  const courseCount = classData._count.courses;
  const groupCount = classData.groups?.length ?? 0;

  const cards = [
    {
      title: "Étudiants & Invitations",
      description:
        "Invitez des étudiants par lien ou QR code et suivez leurs inscriptions.",
      href: `${personal.classes(slug)}/${classId}/invitation`,
      icon: UserPlus,
      actionLabel: "Gérer les invitations",
    },
    {
      title: "Cours & Matières",
      description:
        "Retrouvez les cours associés à cette classe et leur contenu pédagogique.",
      href: `${personal.classes(slug)}/${classId}/courses`,
      icon: BookOpen,
      actionLabel: "Voir les cours",
    },
    {
      title: "Planning & Séances",
      description:
        "Consultez les créneaux et planifiez les séances de cette classe.",
      href: `${personal.home(slug)}/planning?classId=${encodeURIComponent(classId)}`,
      icon: Calendar,
      actionLabel: "Ouvrir le planning",
    },
    {
      title: "Émargement & Présences",
      description: "Consultez les check-ins, les présences et les absences.",
      href: `${personal.home(slug)}/attendance`,
      icon: ClipboardCheck,
      actionLabel: "Voir les présences",
    },
  ];

  return (
    <div className="bg-background px-4 py-4 sm:px-6">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <header className="space-y-3">
          <Link
            href={personal.classes(slug)}
            className="inline-flex min-h-9 items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            <span>Mes classes</span>
          </Link>

          <div className="space-y-3">
            <h1 className="break-words text-2xl font-bold tracking-tight text-pretty">
              {classData.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Users aria-hidden="true" className="size-4" />
                {studentCount} étudiant{studentCount > 1 ? "s" : ""}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen aria-hidden="true" className="size-4" />
                {courseCount} cours
              </span>
              {groupCount > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Users aria-hidden="true" className="size-4" />
                  {groupCount} groupe{groupCount > 1 ? "s" : ""}
                </span>
              )}
   
            </div>
          </div>
        </header>

        <nav aria-label={`Espaces de la classe ${classData.name}`}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.title}
                  href={card.href}
                  className="group flex min-w-0 items-start gap-4 rounded-xs border border-foreground/20 bg-foreground/[0.04] p-4 transition-colors hover:border-foreground/35 hover:bg-foreground/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="inline-flex size-10 shrink-0 items-center justify-center rounded-md border border-foreground/10 bg-foreground/[0.04] text-foreground transition-colors group-hover:border-foreground/25 group-hover:bg-foreground/[0.08]">
                    <Icon aria-hidden="true" className="size-5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold tracking-tight text-foreground/90 transition-colors group-hover:text-foreground">
                      {card.title}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                      {card.description}
                    </p>
                    <span className="mt-3 flex items-center justify-between gap-3 text-sm font-medium text-foreground/70 transition-colors group-hover:text-foreground">
                      {card.actionLabel}
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                      />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
