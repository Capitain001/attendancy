// src/app/(app)/personal/[slug]/teacher/classes/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import type { ClassType } from "@/generated/prisma/client";
import { cn } from "@/lib/utils";
import { personal } from "@/modules/personal/paths";
import { getFeedback } from "@/utils/server/form/action";
import { resolveClassesData } from "./helper";
import { resolveSlugPaths } from "@/lib/paths";
import { PersonalClassCard } from "@/components/personal/teacher/class/PersonalClassCard";
import {
  CreateClassModal,
  CreateClassTrigger,
  createClassModalId,
} from "@/components/personal/teacher/class/CreateClassModal";
import { FeedbackToast } from "@/components/tools/toast/FeedbackToast";
import { PersonalClassPlaceholder } from "@/components/personal/teacher/class/PersonalClassPlaceholder";
import { PersonalInvitationCard } from "@/components/personal/teacher/class/invitation/PersonalInvitationCard";

export const metadata: Metadata = {
  title: "Mes classes | Attendancy",
  robots: { index: false, follow: false },
};

// Ordre d'affichage des sections. `satisfies` garantit que chaque entrée
// est un ClassType valide : une faute de frappe ici ne compile pas.
const CLASS_SECTIONS = [
  { type: "COHORT", title: "Cohortes", addLabel: "Ajouter une cohorte" },
  { type: "THEMATIC", title: "Thématiques", addLabel: "Ajouter une classe thématique" },
] as const satisfies readonly { type: ClassType; title: string; addLabel: string }[];

const grid = "grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3";

export default async function PersonalTeacherClassesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string; status?: string; type?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);

  const { classes, quota, loadError, canAddClass } = await resolveClassesData();
  const hrefs = resolveSlugPaths(slug, personal);
  const feedback = getFeedback("class", query);

  const activeCount = quota?.activeCount ?? 0;

  const sections = CLASS_SECTIONS.map((section) => ({
    ...section,
    group: (classes ?? []).filter((class_) => class_.type === section.type),
  }));

  // Défaut : type de la classe modifiée en dernier (une classe qu'on vient de
  // créer ou de renommer est la plus récente). ?type= prime pour les clics.
  const latestType = [...(classes ?? [])].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
  )[0]?.type;

  const activeSection =
    sections.find((s) => s.type === query.type) ??
    sections.find((s) => s.type === latestType) ??
    sections[0];

  return (
    <div className="px-4 pt-4 pb-8 sm:px-6">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <header className="flex items-baseline justify-between gap-4">
          <h1 className="text-xl font-semibold text-foreground">Mes classes</h1>
          <p
            className="rounded-xs bg-muted/40 px-2 py-0.5 text-sm tabular-nums text-foreground/75"
            aria-label={`${activeCount} classes actives${quota?.maxClasses == null ? "" : ` sur ${quota.maxClasses}`}`}
          >
            {activeCount}
            {quota?.maxClasses != null && `/${quota.maxClasses}`}
          </p>
        </header>

        {loadError && (
          <p
            role="alert"
            className="rounded-xs border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            Impossible de charger vos classes ou votre quota. Actualisez la page pour réessayer.
          </p>
        )}

        <FeedbackToast error={feedback.error} status={feedback.status} />

        {canAddClass ? (
          <CreateClassTrigger />
        ) : !loadError ? (
          <p className="rounded-xs border border-foreground/20 px-4 py-3 text-sm text-foreground/75">
            Vous avez atteint la limite de classes actives de votre espace.
          </p>
        ) : null}
        <nav aria-label="Types de classes" className="flex justify-between ">
          {sections.map(({ type, title, group }) => {
            const isActive = type === activeSection.type;
            return (
              <Link
                key={type}
                href={`${hrefs.classes}?type=${type}`}
                scroll={false}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "-mb-px flex items-baseline gap-2 border-b-2 pb-2 text-sm",
                  isActive
                    ? "border-foreground font-bold text-foreground/90"
                    : "border-transparent text-foreground/50 hover:text-foreground/75",
                )}
              >
                {title}
                <span className="font-mono text-xs font-normal tabular-nums text-foreground/60">
                  {group.length}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className={grid}>
          <PersonalClassPlaceholder
            label={activeSection.addLabel}
            disabled={!canAddClass}
            popoverTarget={createClassModalId(activeSection.type)}
            className="hidden sm:flex"
          />
          {activeSection.group.map((class_) => (
            <PersonalClassCard
              key={class_.id}
              class_={class_}
              href={`${hrefs.classes}/${encodeURIComponent(class_.id)}`}
            />
          ))}
        </div>

        {canAddClass && (
          <>
            <CreateClassModal />
            {CLASS_SECTIONS.map(({ type }) => (
              <CreateClassModal key={type} type={type} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}