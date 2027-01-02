// src/components/layout/sidebar/ui/RoleSidebarSlots.tsx
// Parties des layouts à sidebar propres à la requête (cookies, params).
// Chacune se place sous son propre <Suspense> : le layout reste synchrone et
// `{children}` n'attend pas la sidebar ni le fil d'Ariane.
import { Skeleton } from "@/components/ui/skeleton";
import { UserSidebarSlot } from "@/components/layout/sidebar";
import { BreadcrumbLayout } from "@/components/layout/sidebar/ui/BreadcrumbLayout";
import { getSerializableRoutes } from "@/components/layout/sidebar/nav";
import type { Route } from "@/components/layout/sidebar/types";
import { getUserInfo } from "@/modules/user";

type Params = Promise<{ slug: string }>;

export async function RoleSidebar({ params, routes }: { params: Params; routes: Route[] }) {
  const [user, { slug }] = await Promise.all([getUserInfo(), params]);

  return <UserSidebarSlot routes={routes} user={user ?? undefined} slug={slug} />;
}

/** Réserve la largeur de la sidebar (desktop) pour éviter un saut de mise en page. */
export function RoleSidebarSkeleton() {
  return (
    <div aria-hidden className="hidden w-[var(--sidebar-width)] shrink-0 p-2 md:block">
      <Skeleton className="size-full" />
    </div>
  );
}

export async function RoleBreadcrumb({
  params,
  routes,
  homeLabel,
  segment,
}: {
  params: Params;
  routes: Route[];
  homeLabel: string;
  /** Segment d'URL du rôle : "direction", "teacher" ou "student". */
  segment: string;
}) {
  const { slug } = await params;

  return (
    <BreadcrumbLayout
      routes={getSerializableRoutes(routes)}
      homeLabel={homeLabel}
      homeHref={`/${slug}/${segment}`}
    />
  );
}
