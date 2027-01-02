// src/app/(app)/[slug]/settings/layout.tsx
import { getUserInfo } from "@/modules/user";
import { redirect } from "next/navigation";
import { SettingsSidebar } from "@/components/users/settings/SettingsSidebar";
import { Suspense } from "react";

/** Sidebar des paramètres : dépend de l'utilisateur et du slug. */
async function SettingsNav({ params }: { params: Promise<{ slug: string }> }) {
  const user = await getUserInfo();

  if (!user || !user.id) {
    redirect("/login");
  }

  const { slug } = await params;

  return <SettingsSidebar user={user} slug={slug} />;
}

export default function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="mx-auto w-full h-full min-h-0 flex flex-col p-2 sm:p-4 md:p-6">
      <div className="flex flex-1 flex-col md:flex-row min-h-0 rounded-xl  border border-border/70 bg-card shadow-xl overflow-hidden transition-all">
        <Suspense
          fallback={
            <div
              aria-hidden
              className="h-14 w-full shrink-0 border-b border-border/60 bg-muted/40 md:h-auto md:w-64 md:border-b-0 md:border-r"
            />
          }
        >
          <SettingsNav params={params} />
        </Suspense>
        <main className="flex-1 min-h-0 p-4 sm:p-6 md:p-8 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
