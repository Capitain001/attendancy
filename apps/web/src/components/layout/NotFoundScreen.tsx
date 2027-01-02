"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";

export function NotFoundScreen({
  title = "Ressource introuvable",
  description = "Cette ressource n'est pas disponible",
  homeHref = "/auth/redirect",
  homeLabel = "Retour à mon espace",
  fullScreen = false,
}: {
  title?: string;
  description?: string;
  homeHref?: string;
  homeLabel?: string;
  fullScreen?: boolean;
}) {
  const router = useRouter();

  return (
    <main
      className={`flex flex-1 flex-col items-center justify-center px-6 py-16 text-center ${
        fullScreen ? "min-h-dvh" : ""
      }`}
    >
      <div className="flex max-w-sm flex-col items-center gap-5">
        <p className="font-mono text-xs font-medium tracking-widest text-muted-foreground">
          404
        </p>

        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xs"
            onClick={() => router.back()}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Retour
          </Button>
          <Button asChild size="sm" className="rounded-xs">
            <Link href={homeHref}>{homeLabel}</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
