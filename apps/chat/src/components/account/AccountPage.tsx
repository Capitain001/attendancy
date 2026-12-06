//apps/chat/src/components/account/AccountPage.tsx
import { useEffect, useState, type ReactNode } from "react";
import { KeyRound, LogOut, ShieldAlert, Smartphone } from "lucide-react";
import { getDeviceId, getDevicePublicKey, logout, useAuthUser } from "@attendancy/auth";
import { UserIcon } from "@attendancy/ui";
import { cn } from "@/lib/utils";

// Écran Compte : qui je suis, quel appareil est-ce, comment mes messages sont signés, et la
// sortie (déconnexion avec effacement des données locales). Il explique aussi le cas critique
// « messages refusés pour signature invalide », même si la rotation de clé reste à faire.

const CARD = "flex flex-col gap-3 rounded-2xl bg-chat-surface-raised p-4 ring-1 ring-chat-divider";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <dt className="shrink-0 text-foreground/60">{label}</dt>
      <dd className="min-w-0 break-all text-right font-medium text-foreground">{children}</dd>
    </div>
  );
}

// Empreinte courte de la clé publique : de quoi comparer deux appareils sans afficher la clé entière
const shorten = (value: string) => `${value.slice(0, 8)}…${value.slice(-4)}`;

export function AccountPage() {
  const user = useAuthUser();
  const userId = user?.id;
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [keyProblem, setKeyProblem] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  // La clé est lue (ou créée si elle manque, comme à la connexion) : le stockage local peut
  // être indisponible, on le dit au lieu de l'ignorer.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getDevicePublicKey(userId)
      .then((key) => {
        if (!cancelled) {
          setFingerprint(shorten(key));
          setKeyProblem(false);
        }
      })
      .catch(() => {
        if (!cancelled) setKeyProblem(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function signOut() {
    setLeaving(true);
    setLeaveError(null);
    try {
      await logout();
    } catch (error) {
      setLeaveError(error instanceof Error ? error.message : String(error));
      setLeaving(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 p-4 md:p-6">
      <section aria-labelledby="acc-profile" className={cn(CARD, "flex-row items-center gap-4")}>
        <UserIcon
          name={user?.name}
          avatarUrl={user?.avatar_url}
          updatedAt={user?.updated_at}
          status={user?.status}
          className="size-14 shrink-0 border border-border/40 bg-muted"
        />
        <div className="min-w-0">
          <h2 id="acc-profile" className="truncate text-lg font-semibold text-foreground">
            {user?.name ?? "Compte"}
          </h2>
          <p className="truncate text-sm text-foreground/60">{user?.organization?.name ?? ""}</p>
        </div>
      </section>

      <section aria-labelledby="acc-device" className={CARD}>
        <h2 id="acc-device" className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Smartphone className="size-4 text-foreground/70" aria-hidden />
          Cet appareil
        </h2>
        <dl className="flex flex-col gap-1.5">
          <Field label="Identifiant">{shorten(getDeviceId())}</Field>
        </dl>
      </section>

      <section aria-labelledby="acc-key" className={CARD}>
        <h2 id="acc-key" className="flex items-center gap-2 text-base font-semibold text-foreground">
          <KeyRound className="size-4 text-foreground/70" aria-hidden />
          Signature des messages
        </h2>
        <p className="text-sm text-foreground/70">
          Chaque message est signé par une clé propre à vous sur cet appareil. C&apos;est la preuve que vous en
          êtes l&apos;auteur quand il traverse un autre réseau.
        </p>
        <dl className="flex flex-col gap-1.5">
          <Field label="Clé de signature">
            {keyProblem ? "Indisponible" : fingerprint ? `Prête (${fingerprint})` : "Lecture…"}
          </Field>
        </dl>
        {keyProblem && (
          <p role="alert" className="text-sm text-destructive">
            Le stockage de l&apos;appareil ne permet pas de lire la clé. Vos messages ne pourront pas être signés.
          </p>
        )}
      </section>

      {/* Cas critique : le serveur refuse les messages (SIGNATURE_INVALID). Expliqué ici, car il ne
          se corrige pas depuis l'écran des messages. */}
      <section aria-labelledby="acc-refused" className={CARD}>
        <h2 id="acc-refused" className="flex items-center gap-2 text-base font-semibold text-foreground">
          <ShieldAlert className="size-4 text-foreground/70" aria-hidden />
          Messages refusés par le serveur
        </h2>
        <p className="text-sm text-foreground/70">
          Si vos messages restent refusés pour « signature invalide », la clé de cet appareil ne correspond plus à
          celle que le serveur connaît pour vous. Cela arrive quand les données de l&apos;application ont été
          effacées : une nouvelle clé a été créée, mais le serveur garde l&apos;ancienne.
        </p>
        <p className="text-sm text-foreground/70">
          Le remplacement de clé n&apos;est pas encore disponible : contactez l&apos;administrateur de votre
          organisation pour qu&apos;il réinitialise l&apos;enregistrement de cet appareil. Les messages déjà
          reçus restent lisibles.
        </p>
      </section>

      <section aria-labelledby="acc-leave" className={CARD}>
        <h2 id="acc-leave" className="text-base font-semibold text-foreground">
          Déconnexion
        </h2>
        <p className="text-sm text-foreground/70">
          Se déconnecter efface les données conservées sur cet appareil (conversations en cache). Si des messages
          sont encore en attente d&apos;envoi, attendez le retour de la connexion avant de vous déconnecter : ils
          risquent sinon de ne jamais partir.
        </p>
        {leaveError && (
          <p role="alert" className="text-sm text-destructive">
            Déconnexion impossible : {leaveError}
          </p>
        )}
        <button
          type="button"
          disabled={leaving}
          onClick={() => void signOut()}
          className="inline-flex min-h-chat-touch items-center justify-center gap-2 self-start rounded-xl bg-destructive px-5 text-sm font-medium text-destructive-foreground transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LogOut className="size-4" aria-hidden />
          {leaving ? "Déconnexion…" : "Se déconnecter"}
        </button>
      </section>
    </div>
  );
}
