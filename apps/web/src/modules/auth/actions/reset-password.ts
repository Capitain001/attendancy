// src/modules/auth/actions/reset-password.ts
"use server";

import { redirect } from "next/navigation";
import { safeParse } from "valibot";
import { resetPassword, updateAuthUser } from "../supabase";
import { signupMemberSchema } from "../members/validation";

type ResetPasswordState = { success: true } | { error: string } | null;

export async function forgotPassword(
  _prevState: ResetPasswordState,
  formData: FormData
): Promise<ResetPasswordState> {
  const email = formData.get("email") as string;

  if (!email) return { error: "Email requis" };

  const { success, error } = await resetPassword(email);

  if (!success) return { error: error ?? "Erreur lors de l'envoi du lien" };

  return { success: true };
}

// Nouveau mot de passe de l'utilisateur en session (mêmes règles que l'invitation)
export async function updatePassword(
  _prevState: { error: string } | null,
  formData: FormData
) {
  const result = safeParse(signupMemberSchema, {
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!result.success) {
    return { error: result.issues[0]?.message ?? "Validation échouée" };
  }

  const { error } = await updateAuthUser(result.output.password);
  if (error) return { error };

  redirect("/auth/redirect");
}
