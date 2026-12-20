// src/features/personal/services/course/form.ts
//apps\web\src\features\personal\services\course\form.ts

// Versions « formulaire » (FormData + redirect) des actions de cours.
//
// Chemin "" : redirection relative, la page courante est rechargée avec
// ?status=<verb> ou ?error=<verb>. Aucun resolver, donc pas de classId à reconstruire.
"use server";

import { toFormAction, withRedirect } from "@/utils/server/form/action";
import { formDataToObject } from "@/utils/server/form/data";
import { createPersonalCourseAction, updatePersonalCourseAction } from "./actions";

// Champs : classId, name
export const createPersonalCourseFormAction = withRedirect(
  toFormAction(createPersonalCourseAction),
  "create",
  "",
);

// Chaîne vide → NaN : le schéma (v.number) la refuse, là où Number("") donnerait 0 en silence.
function toNumber(value: unknown) {
  const text = String(value ?? "").trim();
  return text === "" ? NaN : Number(text);
}

// Champs : data.name, data.description, data.credits, data.durationTotal
// courseId vient de la page (params), injecté ici : jamais lu depuis le formulaire.
const update = withRedirect(toFormAction(updatePersonalCourseAction), "update", "");

export async function updatePersonalCourseFormAction(courseId: string, formData: FormData) {
  formData.set("courseId", courseId);
  return update(formData);
}