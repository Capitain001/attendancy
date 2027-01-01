import Link from "next/link";

import { Button } from "@/components/ui/button";
import { LOGIN_URL } from "@/config/url";
import { buildPathWithNext } from "@/modules/auth/next-path";
import { buildClassJoinPath } from "@/services/class-access/join-link";

export function JoinClassSignInPrompt({ code }: { code: string }) {
  const joinPath = buildClassJoinPath(code);

  return (
    <>
      <h1 className="text-2xl font-semibold">Rejoindre une classe</h1>
      <p className="text-muted-foreground">Connectez-vous pour continuer.</p>
      <Button asChild>
        <Link href={buildPathWithNext(LOGIN_URL, joinPath)}>Se connecter</Link>
      </Button>
      <Button asChild variant="outline">
        <Link href={buildPathWithNext("/auth/signup/personal", joinPath)}>Créer un compte</Link>
      </Button>
    </>
  );
}
