// src/modules/invitation/email-verification.ts
import "server-only";

export type EmailVerification = {
  result: "valid" | "invalid" | "unknown";
  suggestion: string | null;
};

/** Interroge QuickEmailVerification sans envoyer de mail. Lève si le service ne répond pas. */
export async function verifyEmail(email: string): Promise<EmailVerification> {
  const { QEV_URL, QEV_API_KEY } = process.env;
  if (!QEV_URL || !QEV_API_KEY) throw new Error("QEV_URL ou QEV_API_KEY manquant");

  const url = new URL(QEV_URL);
  url.searchParams.set("email", email);
  url.searchParams.set("apikey", QEV_API_KEY);

  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`QuickEmailVerification : ${res.status}`);

  const data: { result?: string; did_you_mean?: string } = await res.json();
  if (data.result !== "valid" && data.result !== "invalid" && data.result !== "unknown") {
    throw new Error("QuickEmailVerification : réponse inattendue");
  }
  return { result: data.result, suggestion: data.did_you_mean || null };
}
