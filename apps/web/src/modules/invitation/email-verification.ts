// src/modules/invitation/email-verification.ts
// Vérification locale d'une adresse : faute de frappe, domaine jetable, DNS.
// Délais en millisecondes. Runtime Node uniquement (node:dns indisponible en Edge).
import "server-only";

import { Resolver } from "node:dns/promises";
import { isDisposableEmailDomain } from "disposable-email-domains-js";

/** Passer à true pour refuser les domaines jetables (autorisés tant qu'on est en dev). */
const BLOCK_DISPOSABLE = false;

const DNS_TIMEOUT = 3000;
const DNS_TRIES = 2;

/** Domaines courants : référence pour les suggestions, jamais signalés comme fautes. */
const COMMON_DOMAINS = [
  "gmail.com", "yahoo.com", "yahoo.fr", "hotmail.com", "hotmail.fr", "outlook.com",
  "outlook.fr", "live.com", "live.fr", "icloud.com", "ymail.com", "mail.com",
  "gmx.com", "protonmail.com", "proton.me", "orange.fr", "laposte.net",
];

export type EmailVerification = {
  result: "valid" | "invalid" | "unknown";
  suggestion: string | null;
  reason: "disposable" | null;
};

/** Vrai si une seule insertion, suppression, substitution ou inversion sépare a de b. */
function isOneTypoAway(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;

  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;

  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);

  const substitution = a.slice(i + 1) === b.slice(i + 1);
  const swap = a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  return substitution || swap;
}

/** Propose l'adresse corrigée, ou null. La saisie n'est jamais modifiée d'office. */
function suggestEmail(local: string, domain: string): string | null {
  if (COMMON_DOMAINS.includes(domain)) return null;
  const match = COMMON_DOMAINS.find((common) => isOneTypoAway(domain, common));
  return match ? `${local}@${match}` : null;
}

const dnsCode = (error: unknown) => (error as NodeJS.ErrnoException).code;

/** Le domaine peut-il recevoir du mail ? « unknown » si le DNS ne permet pas de trancher. */
async function checkDomain(domain: string): Promise<EmailVerification["result"]> {
  const resolver = new Resolver({ timeout: DNS_TIMEOUT, tries: DNS_TRIES });

  try {
    const records = await resolver.resolveMx(domain);
    // « null MX » (RFC 7505) : le domaine déclare ne recevoir aucun mail.
    const refusesMail = records.length === 1 && ["", "."].includes(records[0].exchange);
    if (refusesMail) return "invalid";
    if (records.length > 0) return "valid";
  } catch (error) {
    if (dnsCode(error) === "ENOTFOUND") return "invalid"; // domaine inexistant
    if (dnsCode(error) !== "ENODATA") return "unknown"; // panne ou lenteur
  }

  // Sans MX, le mail est remis à l'adresse A/AAAA du domaine (RFC 5321).
  const lookups = await Promise.allSettled([
    resolver.resolve4(domain),
    resolver.resolve6(domain),
  ]);
  if (lookups.some((l) => l.status === "fulfilled" && l.value.length > 0)) return "valid";

  const undecided = lookups.some(
    (l) => l.status === "rejected" && !["ENODATA", "ENOTFOUND"].includes(dnsCode(l.reason) ?? ""),
  );
  return undecided ? "unknown" : "invalid";
}

/** Vérifie une adresse déjà validée en syntaxe, sans envoyer de mail. */
export async function verifyEmail(email: string): Promise<EmailVerification> {
  const at = email.lastIndexOf("@");
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  const suggestion = suggestEmail(local, domain);

  if (BLOCK_DISPOSABLE && isDisposableEmailDomain(domain)) {
    return { result: "invalid", suggestion, reason: "disposable" };
  }

  return { result: await checkDomain(domain), suggestion, reason: null };
}
