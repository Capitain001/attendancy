-- =============================================================================
-- 60_evaluation.sql — Module évaluation (Evaluation)
--
--   · Une évaluation qui porte une note ou une dispense ne peut pas être
--     supprimée : le parcours applicatif retire d'abord les notes, après
--     confirmation de l'enseignant, dans la même transaction.
--   · Pas de contrainte de plage sur score (validation applicative Valibot).
--   · La clôture de période (Term.lockedAt) reste une garde applicative.
-- =============================================================================

CREATE OR REPLACE FUNCTION prevent_graded_evaluation_delete()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "public"."Grade"
    WHERE "evaluationId" = OLD."id" AND ("score" IS NOT NULL OR "isExcused")
  ) THEN
    RAISE EXCEPTION 'Evaluation notee : suppression interdite';
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_prevent_graded_evaluation_delete ON "public"."Evaluation";
CREATE TRIGGER trigger_prevent_graded_evaluation_delete
BEFORE DELETE ON "public"."Evaluation"
FOR EACH ROW
EXECUTE FUNCTION prevent_graded_evaluation_delete();
