// src/hooks/data/student-enrollments/useEmailEntries.ts
"use client";

import { useRef, useState } from "react";

import { verifyEmailAction } from "@/modules/invitation/email-verification.actions";

export type EmailEntry = {
  email: string;
  status: "checking" | "valid" | "invalid" | "suggestion" | "unverified";
  suggestion?: string;
  reason?: "disposable";
};

export function useEmailEntries() {
  const [entries, setEntries] = useState<EmailEntry[]>([]);
  // Évite de revérifier la même adresse.
  const cache = useRef(new Map<string, EmailEntry>());

  // Une puce retirée entre-temps n'est pas retrouvée : sa réponse est ignorée.
  const resolve = (next: EmailEntry) =>
    setEntries((prev) => prev.map((e) => (e.email === next.email ? next : e)));

  const check = async (email: string) => {
    try {
      const res = await verifyEmailAction(email);
      if (!res.data || res.data.result === "unknown") {
        return resolve({ email, status: "unverified" });
      }
      const { result } = res.data;
      const suggestion = res.data.suggestion ?? undefined;
      const entry: EmailEntry = {
        email,
        status: result === "invalid" ? "invalid" : suggestion ? "suggestion" : "valid",
        suggestion,
        reason: res.data.reason ?? undefined,
      };
      cache.current.set(email, entry);
      resolve(entry);
    } catch {
      resolve({ email, status: "unverified" }); // réseau coupé : affiché comme tel
    }
  };

  const add = (emails: string[]) => {
    if (emails.length === 0) return;
    setEntries((prev) => [
      ...prev,
      ...emails
        .filter((email) => !prev.some((e) => e.email === email))
        .map((email) => cache.current.get(email) ?? { email, status: "checking" as const }),
    ]);
    for (const email of emails) {
      if (!cache.current.has(email)) void check(email);
    }
  };

  const remove = (email: string) => setEntries((prev) => prev.filter((e) => e.email !== email));
  const keepOnly = (emails: Set<string>) =>
    setEntries((prev) => prev.filter((e) => emails.has(e.email)));

  return { entries, add, remove, keepOnly };
}
