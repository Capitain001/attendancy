// src/services/class-access/policy.ts
// Client-safe : utilisé par l'UI prof et par le futur module class-join.
//
// Un seul code par classe, identique pour le QR, le lien et la saisie manuelle.
//
// FLOW
//   1. Le prof ouvre l'accès     openClassAccessAction → openUntil = maintenant + 15 jours
//                                (le code est créé à la première ouverture, puis conservé)
//   2. Un élève scanne           class-join → getClassAccessByCode → isClassAccessOpen
//   3. Fermeture manuelle        closeClassAccessAction → openUntil = null
//   4. Fermeture automatique     openUntil dépassé : le bouton prof repasse sur « désactivé »
//
// La fermeture automatique évite l'oubli d'un accès laissé ouvert longtemps.
// Aucune tâche planifiée : la date est comparée à la lecture, et l'usage du
// code ne la prolonge pas.
//
// ⚠ Appeler isClassAccessOpen hors d'un 'use cache', sinon l'état resterait figé.

export function isClassAccessOpen(openUntil: Date | null, now: Date) {
  return openUntil !== null && openUntil > now
}
