// src/app/(app)/[slug]/layout.tsx

// import { OrganizationProvider } from "@/providers/OrganizationProvider";
import { UserProvider } from "@/contexts/UserContext";
import { getUserInfo } from '@/modules/user';
import { redirect } from "next/navigation";

// Contrôle d'accès : rien ne doit s'afficher avant de connaître l'utilisateur.
// Ce segment bloque donc volontairement (seulement à l'entrée dans l'espace,
// le layout reste monté ensuite) ; les segments enfants restent validés.
export const instant = false;

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

export default async function OrganizationLayout({
  children,
  params,
}: LayoutProps) {
  const [{ slug }, user] = await Promise.all([params, getUserInfo()]);

  if (!user?.id) {
    redirect("/login");
  }

  // if (userInfo.slug !== slug) {
  //   redirect(`/${userInfo.slug}`);
  // }

  return (
    <div className="scrollbar-hidden h-full overflow-hidden">
       {/* <UserProvider initialUser={user}> */}
          {children}
        {/* </UserProvider> */}
    </div>
  );
}
