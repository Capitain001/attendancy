// src/modules/invitation/email-verification.actions.ts
"use server";

import * as v from "valibot";

import { getAuthorization } from "@/modules/auth";
import { getUserInfo } from "@/services/user";
import { verifyEmail } from "./email-verification";
import { emailSchema } from "./validation";

export async function verifyEmailAction(email: string) {
  try {
    const parsed = v.safeParse(emailSchema, email);
    if (!parsed.success) return { error: "Format d'email invalide" };

    // Réservé aux émetteurs d'invitations : le quota est limité.
    const user = await getUserInfo();
    if (!user) return { error: "Non autorisé" };
    const auth =
      user.role === "TEACHER" && user.organization?.type === "PERSONAL"
        ? getAuthorization(user, "TEACHER", undefined, { allowPersonalOrg: true })
        : getAuthorization(user, "DIRECTION");
    if (auth.error) return { error: auth.error };

    return { data: await verifyEmail(parsed.output) };
  } catch (error) {
    console.error("verifyEmailAction:", error);
    return { error: "Vérification indisponible" };
  }
}
