// src/components/personal/teacher/courses/CourseRows.tsx
// Lignes « libellé / valeur » séparées par des traits : visuel du sheet de détail de séance
// (TeacherScheduleDetailSheet), repris en composants serveur. Aucun JS client.
import type { ReactNode } from "react";

// ═══ STYLES ═════════════════════════════════════════════════════════════

// Conteneur commun : lignes empilées, un trait fin entre chaque.
const list = "flex flex-col divide-y divide-border text-sm";

const label = "text-muted-foreground";

// Champ de saisie : bordure fine, texte aligné à droite comme la valeur qu'il remplace.
// Focus : anneau natif du thème (aucun JS).
const control =
  "min-w-0 rounded-sm border border-input bg-background px-3 py-2 text-right text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

// ═══ AFFICHAGE ══════════════════════════════════════════════════════════

// Liste de définitions : sémantique native pour libellé + valeur.
export function CourseInfoList({ children }: { children: ReactNode }) {
  return <dl className={list}>{children}</dl>;
}

export function CourseInfoRow({ label: text, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between py-3">
      <dt className={label}>{text}</dt>
      <dd className="font-medium text-foreground">{value}</dd>
    </div>
  );
}

// ═══ ÉDITION ════════════════════════════════════════════════════════════

export function CourseFieldList({ children }: { children: ReactNode }) {
  return <div className={list}>{children}</div>;
}

interface CourseFieldRowProps {
  label: string;
  name: string;
  defaultValue: string | number;
  type?: "text" | "number";
  required?: boolean;
  maxLength?: number;
  min?: number;
  step?: number;
  // Texte statique après le champ (ex. « h »). Purement visuel.
  suffix?: string;
}

// Même ligne que l'affichage, la valeur devient un champ. Le <label> englobant relie
// le texte au champ nativement : cliquer sur le libellé donne le focus.
export function CourseFieldRow({
  label: text,
  name,
  defaultValue,
  type = "text",
  required,
  maxLength,
  min,
  step,
  suffix,
}: CourseFieldRowProps) {
  return (
    <label className="flex items-center justify-between gap-4 py-3">
      <span className={label}>{text}</span>
      <span className="flex items-center gap-2">
        <input
          name={name}
          type={type}
          defaultValue={defaultValue}
          required={required}
          maxLength={maxLength}
          min={min}
          step={step}
          // Nombre : champ court. Texte : champ large, qui rétrécit sur petit écran.
          className={`${control} ${type === "number" ? "w-24" : "w-44 sm:w-64"}`}
        />
        {suffix && <span className="text-muted-foreground">{suffix}</span>}
      </span>
    </label>
  );
}

interface CourseTextareaRowProps {
  label: string;
  name: string;
  defaultValue: string;
  maxLength?: number;
}

// Description : libellé au-dessus, zone de texte pleine largeur (texte aligné à gauche).
export function CourseTextareaRow({ label: text, name, defaultValue, maxLength }: CourseTextareaRowProps) {
  return (
    <label className="flex flex-col gap-3 py-3">
      <span className={label}>{text}</span>
      <textarea
        name={name}
        rows={4}
        defaultValue={defaultValue}
        maxLength={maxLength}
        className={`${control} w-full text-left font-normal`}
      />
    </label>
  );
}