// src/components/personal/teacher/attendance/PersonalTeacherAttendanceOverview.tsx
// Vue principale de présence enseignant :
//   1. Section principale : présence personnelle de l'enseignant (indicateurs + séances récentes)
//   2. Section secondaire : présence des étudiants à ses cours (synthèse 30 j, par cours, à surveiller)
// Composant de présentation pur : les destinations de navigation arrivent via `links`
// (absents tant que les vues détaillées ne sont pas branchées).
import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  ABSENTEEISM_RATE_THRESHOLD,
  computeAttendanceRate,
  type AttendanceCounts,
} from "@/services/attendance/policy";
import {
  RECENT_SESSIONS_LIMIT,
  TEACHER_OVERVIEW_WINDOW_DAYS,
} from "@/services/attendance/constants";
import type { GetTeacherAttendanceOverviewDto } from "@/services/attendance";
import type { GetTeacherPastSessionsDto } from "@/services/session";
import type { GetTeacherStatsDto } from "@/services/teacher";

type PastSession = GetTeacherPastSessionsDto["sessions"][number];

export interface TeacherAttendanceLinks {
  allSessions?: string;
  session?: (sessionId: string) => string;
  course?: (classId: string, courseId: string) => string;
  student?: (studentId: string) => string;
}

export interface PersonalTeacherAttendanceOverviewProps {
  stats: GetTeacherStatsDto | null;
  recentSessions: PastSession[];
  overview: GetTeacherAttendanceOverviewDto | null;
  loadError?: string | null;
  /** Optionnel : si omis, les lignes restent non-navigantes (préparées pour les vues détaillées). */
  links?: TeacherAttendanceLinks;
}

const dateFormatter = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

const timeFormatter = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
});

function formatRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined) return "—";
  return `${Math.round(rate)} %`;
}

function formatStudentName(firstName: string | null, lastName: string | null): string {
  const full = [firstName, lastName].filter(Boolean).join(" ").trim();
  return full || "Étudiant";
}

function countStatuses(attendances: PastSession["schedule"]["attendances"]): AttendanceCounts {
  return attendances.reduce<AttendanceCounts>((acc, { status }) => {
    acc[status] = (acc[status] ?? 0) + 1;
    return acc;
  }, {});
}

// Ligne cliquable préparée : devient un <Link> dès qu'un href est fourni, sinon reste
// un élément neutre sans navigation (conserve la lisibilité et l'affordance discrète).
function DrilldownRow({
  href,
  children,
  className,
}: {
  href?: string;
  children: ReactNode;
  className?: string;
}) {
  const base = cn(
    "group flex items-center justify-between gap-4 py-3.5 transition-colors",
    href
      ? "-mx-3 rounded-xs px-3 hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      : "-mx-3 rounded-xs px-3 hover:bg-foreground/[0.02]",
    className,
  );

  if (href) {
    return (
      <Link href={href} className={base}>
        {children}
      </Link>
    );
  }

  return <div className={base}>{children}</div>;
}

function SectionHeading({
  title,
  meta,
  action,
}: {
  title: string;
  meta?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </h2>
        {meta && <span className="text-xs text-muted-foreground/75">{meta}</span>}
      </div>
      {action}
    </div>
  );
}

function MetricBlock({
  value,
  unit,
  label,
  muted,
}: {
  value: string | number;
  unit?: string;
  label: string;
  muted?: boolean;
}) {
  return (
    <div className="space-y-1">
      <p
        className={cn(
          "text-3xl font-semibold tabular-nums tracking-tight",
          muted ? "text-foreground/75" : "text-foreground",
        )}
      >
        {value}
        {unit && <span className="ml-0.5 text-base font-normal text-muted-foreground">{unit}</span>}
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

export function PersonalTeacherAttendanceOverview({
  stats,
  recentSessions,
  overview,
  loadError,
  links,
}: PersonalTeacherAttendanceOverviewProps) {
  const visibleSessions = recentSessions.slice(0, RECENT_SESSIONS_LIMIT);
  const globalRate = overview?.totals.rate ?? null;
  const globalRateRounded = globalRate === null ? null : Math.round(globalRate);

  return (
    <main className="min-h-screen bg-background px-4 pt-6 pb-14 sm:px-6">
      <div className="mx-auto w-full max-w-2xl space-y-12">
        {/* ── En-tête sobre ── */}
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Présence</h1>
          <p className="text-sm text-muted-foreground">
            Suivi de votre présence et assiduité aux cours.
          </p>
        </header>

        {loadError && (
          <p
            role="alert"
            className="border-l-2 border-destructive pl-4 text-sm text-destructive"
          >
            {loadError}
          </p>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            SECTION PRINCIPALE : Présence de l'enseignant
        ══════════════════════════════════════════════════════════════════ */}
        <section aria-labelledby="teacher-presence-heading" className="space-y-8">
          <div className="space-y-4">
            <h2
              id="teacher-presence-heading"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Ma présence
            </h2>

            {stats ? (
              <div className="grid grid-cols-2 gap-x-8 gap-y-6 border-y border-border/70 py-6 sm:grid-cols-4">
                <MetricBlock value={stats.assiduite} unit="%" label="Assiduité" />
                <MetricBlock value={stats.ponctualite} unit="%" label="Ponctualité" />
                <MetricBlock value={stats.courses} label="Cours actifs" muted />
                <MetricBlock value={stats.annulations} label="Annulations" muted />
              </div>
            ) : (
              <p className="border-y border-border/70 py-6 text-sm text-muted-foreground">
                Indicateurs personnels indisponibles.
              </p>
            )}
          </div>

          {/* Séances récentes de l'enseignant */}
          <div className="space-y-3">
            <SectionHeading
              title="Séances récentes"
              meta={
                visibleSessions.length > 0
                  ? `${visibleSessions.length} dernière${visibleSessions.length > 1 ? "s" : ""}`
                  : undefined
              }
              action={
                links?.allSessions ? (
                  <Link
                    href={links.allSessions}
                    className="text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                  >
                    Tout voir
                  </Link>
                ) : (
                  <span className="text-xs text-muted-foreground/60">Historique</span>
                )
              }
            />

            {visibleSessions.length === 0 ? (
              <p className="border-t border-border/70 py-6 text-sm text-muted-foreground">
                Aucune séance clôturée pour le moment.
              </p>
            ) : (
              <ul className="divide-y divide-border/70 border-y border-border/70">
                {visibleSessions.map(({ id, status, schedule }) => {
                  const start = new Date(schedule.startTime);
                  const end = new Date(schedule.endTime);
                  const { attended, total, rate } = computeAttendanceRate(
                    countStatuses(schedule.attendances),
                  );

                  return (
                    <li key={id}>
                      <DrilldownRow href={links?.session?.(id)}>
                        <div className="min-w-0 space-y-0.5">
                          <p className="truncate text-sm font-medium text-foreground">
                            {schedule.course.name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            <span className="capitalize">{dateFormatter.format(start)}</span>
                            {" · "}
                            <span className="tabular-nums">
                              {timeFormatter.format(start)} – {timeFormatter.format(end)}
                            </span>
                            {" · "}
                            {schedule.class.name}
                            {schedule.group ? ` (${schedule.group.name})` : ""}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <div className="text-right tabular-nums">
                            {status === "CANCELED" ? (
                              <span className="text-xs font-medium text-destructive">Annulée</span>
                            ) : (
                              <>
                                <p className="text-sm font-medium text-foreground">
                                  {formatRate(rate)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {attended}/{total} présents
                                </p>
                              </>
                            )}
                          </div>
                          <ChevronRight
                            aria-hidden="true"
                            className="size-4 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground/80"
                          />
                        </div>
                      </DrilldownRow>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* ══════════════════════════════════════════════════════════════════
            SECTION SECONDAIRE : Présence des étudiants aux cours
        ══════════════════════════════════════════════════════════════════ */}
        <section
          aria-labelledby="courses-attendance-heading"
          className="space-y-8 border-t border-border pt-10"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="courses-attendance-heading"
                className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Présence à mes cours
              </h2>
              <span className="text-xs text-muted-foreground">
                {TEACHER_OVERVIEW_WINDOW_DAYS} derniers jours
                {overview ? ` · ${overview.totals.sessions} séances` : ""}
              </span>
            </div>

            {overview ? (
              <div className="space-y-4 border-y border-border/70 py-5">
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <p className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">
                      {globalRateRounded === null ? "—" : globalRateRounded}
                      {globalRateRounded !== null && (
                        <span className="ml-0.5 text-sm font-normal text-muted-foreground">%</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">Taux moyen de présence</p>
                  </div>

                  <p className="text-xs tabular-nums text-muted-foreground">
                    {overview.totals.present + overview.totals.late} / {overview.totals.denominator}{" "}
                    présences
                  </p>
                </div>

                {/* Barre de lecture discrète */}
                <div
                  className="h-1 w-full overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-label="Taux moyen de présence aux cours"
                  aria-valuenow={globalRateRounded ?? 0}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-foreground/75 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, globalRateRounded ?? 0))}%` }}
                  />
                </div>

                {/* Répartition sobre par statut */}
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs tabular-nums text-muted-foreground sm:grid-cols-4">
                  <div className="flex items-baseline justify-between sm:block">
                    <dt>Présents</dt>
                    <dd className="font-medium text-foreground">{overview.totals.present}</dd>
                  </div>
                  <div className="flex items-baseline justify-between sm:block">
                    <dt>Retards</dt>
                    <dd className="font-medium text-foreground">{overview.totals.late}</dd>
                  </div>
                  <div className="flex items-baseline justify-between sm:block">
                    <dt>Excusés</dt>
                    <dd className="font-medium text-foreground">{overview.totals.excused}</dd>
                  </div>
                  <div className="flex items-baseline justify-between sm:block">
                    <dt>Absents</dt>
                    <dd className="font-medium text-foreground">{overview.totals.absent}</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <p className="border-y border-border/70 py-5 text-sm text-muted-foreground">
                Statistiques de présence indisponibles.
              </p>
            )}
          </div>

          {/* Ventilation par cours */}
          {overview && (
            <div className="space-y-3">
              <SectionHeading
                title="Par cours"
                meta={
                  overview.byCourse.length > 0 ? `${overview.byCourse.length} cours` : undefined
                }
              />

              {overview.byCourse.length === 0 ? (
                <p className="border-t border-border/70 py-5 text-sm text-muted-foreground">
                  Aucune donnée de présence sur cette période.
                </p>
              ) : (
                <ul className="divide-y divide-border/70 border-y border-border/70">
                  {overview.byCourse.map((course) => {
                    const attended = course.present + course.late;
                    const isLow =
                      course.rate !== null && course.rate < ABSENTEEISM_RATE_THRESHOLD;

                    return (
                      <li key={`${course.courseId}:${course.classId}`}>
                        <DrilldownRow href={links?.course?.(course.classId, course.courseId)}>
                          <div className="min-w-0 space-y-0.5">
                            <p className="truncate text-sm font-medium text-foreground">
                              {course.courseName}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {course.className} · {course.sessions} séance
                              {course.sessions > 1 ? "s" : ""}
                              {course.absent > 0
                                ? ` · ${course.absent} absence${course.absent > 1 ? "s" : ""}`
                                : ""}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-3">
                            <div className="text-right tabular-nums">
                              <p
                                className={cn(
                                  "text-sm font-semibold",
                                  isLow ? "text-destructive" : "text-foreground",
                                )}
                              >
                                {formatRate(course.rate)}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {attended}/{course.denominator}
                              </p>
                            </div>
                            <ChevronRight
                              aria-hidden="true"
                              className="size-4 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground/80"
                            />
                          </div>
                        </DrilldownRow>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* Étudiants à surveiller (affiché uniquement s'il y en a) */}
          {overview && overview.absentees.length > 0 && (
            <div className="space-y-3">
              <SectionHeading
                title="Assiduité à surveiller"
                meta={`Sous ${ABSENTEEISM_RATE_THRESHOLD} %`}
              />

              <ul className="divide-y divide-border/70 border-y border-border/70">
                {overview.absentees.map((student) => {
                  const attended = student.present + student.late;
                  return (
                    <li key={student.studentId}>
                      <DrilldownRow href={links?.student?.(student.studentId)}>
                        <div className="min-w-0 space-y-0.5">
                          <p className="truncate text-sm font-medium text-foreground">
                            {formatStudentName(student.firstName, student.lastName)}
                          </p>
                          <p className="truncate text-xs text-muted-foreground tabular-nums">
                            {student.absent} absence{student.absent > 1 ? "s" : ""}
                            {student.late > 0
                              ? ` · ${student.late} retard${student.late > 1 ? "s" : ""}`
                              : ""}
                            {student.excused > 0
                              ? ` · ${student.excused} excusée${student.excused > 1 ? "s" : ""}`
                              : ""}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <div className="text-right tabular-nums">
                            <p className="text-sm font-semibold text-destructive">
                              {formatRate(student.rate)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {attended}/{student.denominator}
                            </p>
                          </div>
                          <ChevronRight
                            aria-hidden="true"
                            className="size-4 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground/80"
                          />
                        </div>
                      </DrilldownRow>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
