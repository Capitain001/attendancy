// src/components/personal/teacher/class/PersonalClassSummaryCard.tsx
import type { ReactNode } from "react";
import Link from "next/link";
import type { ClassType } from "@/generated/prisma/browser";

// Carte partagée web + teacher : aucun import de Server Action ni de next/navigation
// (docs/techs/hooks-partages.md, règle 3). Les options propres au web passent en `children`.
export type PersonalClassSummary = {
  id: string;
  name: string;
  type: ClassType;
  /** Facultatif : sert uniquement à choisir l'onglet par défaut. */
  updatedAt?: Date | string;
  _count: { courses: number; studentEnrollments: number };
};

type PersonalClassSummaryCardProps = {
  class_: Pick<PersonalClassSummary, "id" | "name" | "_count">;
  /** Sans href, la carte n'est pas cliquable (ex. destination absente côté teacher). */
  href?: string;
  children?: ReactNode;
};

const bodyClass =
  "flex min-h-24 flex-col items-start justify-center gap-1.5 px-4 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary";

export function PersonalClassSummaryCard({ class_, href, children }: PersonalClassSummaryCardProps) {
  const students = class_._count.studentEnrollments;

  const body = (
    <>
      <h2 className="line-clamp-2 text-base font-semibold tracking-tight text-foreground/90">
        {class_.name}
      </h2>
      <p className="text-sm text-foreground/70">
        {class_._count.courses} cours · {students} étudiant{students === 1 ? "" : "s"}
      </p>
    </>
  );

  return (
    <article className="overflow-hidden rounded-xs border border-foreground/20 bg-foreground/[0.04] transition-colors hover:border-foreground/35">
      {href ? (
        <Link href={href} className={bodyClass}>
          {body}
        </Link>
      ) : (
        <div className={bodyClass}>{body}</div>
      )}
      {children}
    </article>
  );
}
