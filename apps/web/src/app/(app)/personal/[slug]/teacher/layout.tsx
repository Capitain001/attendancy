// src/app/(app)/personal/[slug]/teacher/layout.tsx
import { Suspense, type ReactNode } from "react";
import MobileNavMenu from "@/components/layout/to-implemente/mobile-navbar";
import { teacherRoutes } from "@/components/teacher/user/navigation";
import { personal } from "@/modules/personal/paths";

import "@attendancy/ui/styles/themes/teacher.css";
interface LayoutProps {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}

/** Seule partie du layout qui dépend de l'URL : le menu et ses liens. */
async function PersonalTeacherNav({ params }: Pick<LayoutProps, "params">) {
  const { slug } = await params;
  const teacherHome = personal.home(slug);
  const navItems = [
    { heading: "Dashboard", href: teacherHome },
    { heading: "Mes classes", href: personal.classes(slug) },
    ...teacherRoutes
      .filter((route) => route.id !== "dashboard" && route.id !== "unavailabilities")
      .map((route) => ({
        heading: route.title,
        href: `${teacherHome}${route.link.replace("/teacher", "")}`,
      })),
  ];

  return <MobileNavMenu navItems={navItems} />;
}

export default function PersonalTeacherLayout({ children, params }: LayoutProps) {
  return (
    <div className="theme-teacher flex flex-1 flex-col min-h-full bg-background">
      {/* Bouton flottant (position fixe) : aucun espace à réserver */}
      <Suspense fallback={null}>
        <PersonalTeacherNav params={params} />
      </Suspense>
      <div className="flex flex-1 flex-col min-h-0">
        {children}
      </div>
    </div>
  );
}