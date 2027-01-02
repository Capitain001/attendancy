// src/app/(app)/[slug]/student/layout.tsx
//src/app/(attendancy)/[slug]/direction/layout.tsx
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"



import {
  RoleBreadcrumb,
  RoleSidebar,
  RoleSidebarSkeleton,
} from "@/components/layout/sidebar/ui/RoleSidebarSlots"

import type { ReactNode } from "react";
import React, { Suspense } from 'react';
// import { NavTab, RoleLiveBar } from "@/components/live/layout/NavBar";
import { studentRoutes } from "@/components/student/user/navigation";

interface LayoutProps {
  children: ReactNode;
  params: Promise<{
    slug: string; // test
  }>;
}

// Layout synchrone : `params` et l'utilisateur sont lus sous <Suspense>.
const Layout = ({ children, params }: LayoutProps) => {
  return (
    <SidebarProvider className="h-full min-h-0 overflow-hidden">
      <Suspense fallback={<RoleSidebarSkeleton />}>
        <RoleSidebar routes={studentRoutes} params={params} />
      </Suspense>
      <SidebarInset className="min-w-0 min-h-0 overflow-hidden flex flex-col">
        <header className="flex h-12 shrink-0 items-center  transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
          <div className="flex items-center gap-2 px-4 justify-between w-full bg-transparent md:bg-inherit">
            <div className="flex items-center gap-2 ">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-2 h-4" />
              <Suspense fallback={null}>
                <RoleBreadcrumb
                  params={params}
                  routes={studentRoutes}
                  homeLabel="Étudiant"
                  segment="student"
                />
              </Suspense>
            </div>

            <div className="flex items-center gap-2">
              {/* <RoleLiveBar role={"STUDENT"} /> */}

            </div>
          </div>
        </header>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden scrollbar-hidden gap-4 p-2 md:p-4 pt-0">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}


export default Layout;