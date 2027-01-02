// src/app/(app)/[slug]/teacher/layout.tsx
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import {
  RoleBreadcrumb,
  RoleSidebar,
  RoleSidebarSkeleton,
} from "@/components/layout/sidebar/ui/RoleSidebarSlots";
import { Suspense, type ReactNode } from "react";
import { teacherRoutes } from "@/components/teacher/user/navigation";

import MobileNavMenu from "@/components/layout/to-implemente/mobile-navbar";

interface LayoutProps {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}

/** Menu mobile : ses liens dépendent du slug. */
async function TeacherMobileNav({ params }: Pick<LayoutProps, "params">) {
  const { slug } = await params;
  const navItems = teacherRoutes.map((route) => ({
    heading: route.title,
    href: `/${slug}${route.link}`,
  }));

  return <MobileNavMenu navItems={navItems} />;
}

// Layout synchrone : `params` et l'utilisateur sont lus sous <Suspense>.
const Layout = ({ children, params }: LayoutProps) => {
  return (
    <SidebarProvider className="h-full overflow-hidden teacher-theme">
      <Suspense fallback={<RoleSidebarSkeleton />}>
        <RoleSidebar routes={teacherRoutes} params={params} />
      </Suspense>
      <SidebarInset className="min-w-0 overflow-hidden flex flex-col">
        <header className="hidden md:flex h-12 shrink-0 items-center transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
          <div className="flex items-center gap-2 px-4 justify-between w-full bg-transparent md:bg-inherit">
            <div className="flex items-center gap-2">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-2 h-4" />
              <Suspense fallback={null}>
                <RoleBreadcrumb
                  params={params}
                  routes={teacherRoutes}
                  homeLabel="Teacher"
                  segment="teacher"
                />
              </Suspense>
            </div>
          </div>
        </header>
        {/* Bouton flottant (position fixe) : aucun espace à réserver */}
        <Suspense fallback={null}>
          <TeacherMobileNav params={params} />
        </Suspense>
        <div className="flex flex-1 flex-col overflow-y-auto scrollbar-hidden gap-4 p-2 md:p-4 pt-0 min-w-0">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
};

export default Layout;
