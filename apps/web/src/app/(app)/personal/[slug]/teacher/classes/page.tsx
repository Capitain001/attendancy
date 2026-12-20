// src/app/(app)/personal/[slug]/teacher/classes/page.tsx
import type { Metadata } from "next";
import { personal } from "@/modules/personal/paths";
import { getFeedback } from "@/utils/server/form/action";
import { resolveClassesData } from "./helper";
import { resolveSlugPaths } from "@/lib/paths";
import { PersonalClassCardOptions } from "@/components/personal/teacher/class/PersonalClassCard";
import { PersonalClassesScreen } from "@/components/personal/teacher/class/PersonalClassesScreen";
import { CLASS_SECTIONS } from "@/components/personal/teacher/class/classSections";
import {
  CreateClassModal,
  CreateClassTrigger,
  createClassModalId,
} from "@/components/personal/teacher/class/CreateClassModal";
import { FeedbackToast } from "@/components/tools/toast/FeedbackToast";
import { PersonalInvitationCard } from "@/components/personal/teacher/class/invitation/PersonalInvitationCard";

export const metadata: Metadata = {
  title: "Mes classes | Attendancy",
  robots: { index: false, follow: false },
};

export default async function PersonalTeacherClassesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string; status?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);

  const { classes, quota, loadError, canAddClass } = await resolveClassesData();
  const hrefs = resolveSlugPaths(slug, personal);
  const feedback = getFeedback("class", query);

  const activeCount = quota?.activeCount ?? 0;

  // Options web rendues côté serveur (Server Actions) puis passées à l'écran partagé.
  const actionsById = Object.fromEntries(
    (classes ?? []).map(
      (class_) => [class_.id, <PersonalClassCardOptions key={class_.id} class_={class_} />] as const,
    ),
  );
  const addModalIds = {
    COHORT: createClassModalId("COHORT"),
    THEMATIC: createClassModalId("THEMATIC"),
  };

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
        <PersonalClassesScreen
          classes={classes ?? []}
          classHrefBase={hrefs.classes}
          actionsById={actionsById}
          addModalIds={addModalIds}
          canAddClass={canAddClass}
        />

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