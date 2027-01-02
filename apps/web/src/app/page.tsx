// src/app/page.tsx
import OrgLink from "@/components/auth/ui/OrgLink";
import { BackgroundPattern } from "@/components/design/BackgroundPattern";
import { getUserInfo } from "@/modules/user";
import { Github } from "@mynaui/icons-react";
import Link from "next/link";
import { Suspense } from "react";

/** Seule partie propre à la requête (lecture des cookies) : elle est streamée. */
async function HomeAccountLink() {
  const user = await getUserInfo();
  return user ? (
    <div>
      <OrgLink user={user} />
    </div>
  ) : (
    <Link href={"/login"} className="flex">
      connecter vous
    </Link>
  );
}

export default function HomePage() {
  return (
    <main className="flex flex-col min-h-screen items-center justify-center gap-4 ">

      <h1 className="text-2xl font-semibold">attendancy</h1>
              <BackgroundPattern pattern="pattern-noise" opacity={0.55} />
      {/* NB:cette section sert temporairement a rendre accessible le lien de l ettablissement dispo dans le header pr ceux qui test la maquette */}
      {/* cette page est volontairement minimaliste */}
      <div className="flex flex-col items-center gap-4 ">
        <Suspense fallback={<div className="h-10" />}>
          <HomeAccountLink />
        </Suspense>

        <span className="">
          <a href={"https://github.com/Capitain001/attendancy"} target="_blank" className="p-2 ">
            <Github size={24} className="bg-muted/80 rounded-lg "/>
          </a>
        </span>

      </div>
    </main>
  )
}
