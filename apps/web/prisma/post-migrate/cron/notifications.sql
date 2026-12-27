-- ─── Déclencheur des notifications de séance ────────────────────────────────
-- TEST_DB_SKIP : dépend de pg_cron, pg_net et Vault (gérés par Supabase).
-- Un seul job pg_cron, programmé sur la PROCHAINE échéance et reprogrammé
-- à chaque exécution et à chaque écriture qui change le planning.
-- Prérequis, une fois par environnement, dans Supabase Vault :
--   select vault.create_secret('https://<domaine-de-l-app>', 'app_url');
--   select vault.create_secret('<même valeur que CRON_SECRET>', 'cron_secret');

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Prochaine échéance (UTC, comme les colonnes Prisma). NULL = rien à prévoir.
-- Les délais 15 et 30 reprennent reminder.constants.ts, 120 AUTO_CLOSE_DELAY
-- (session/constants.ts).
CREATE OR REPLACE FUNCTION public.next_session_notification_at(p_include_overdue boolean)
RETURNS timestamp LANGUAGE sql VOLATILE SET search_path = public AS $$
  WITH clock AS (SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS now),
  delays AS (
    SELECT 15 AS minutes
  UNION
    SELECT "courseReminderDelay" FROM "NotificationPreference"
    WHERE "courseReminderDelay" IS NOT NULL
  ),
  retries (minutes) AS (VALUES (0), (2)),  -- second essai 2 min après
  instants AS (
    -- Rappels avant cours
    SELECT CASE
             WHEN s."startTime" - make_interval(mins => d.minutes - r.minutes) > c.now
               THEN s."startTime" - make_interval(mins => d.minutes - r.minutes)
             WHEN p_include_overdue THEN c.now  -- séance créée ou déplacée tard
           END AS at
    FROM "Schedule" s, delays d, retries r, clock c
    WHERE s.status = 'PENDING' AND s."deletedAt" IS NULL AND s."startTime" > c.now
      AND r.minutes < d.minutes
      AND NOT EXISTS (SELECT 1 FROM "Session" se WHERE se."scheduleId" = s.id)
    UNION ALL
    -- Demande de clôture puis relance, tant que la séance est ouverte
    SELECT s."endTime" + make_interval(mins => f.minutes + r.minutes)
    FROM "Session" se
    JOIN "Schedule" s ON s.id = se."scheduleId"
    CROSS JOIN (VALUES (0), (30)) AS f (minutes)
    CROSS JOIN retries r
    WHERE se.status = 'ACTIVE' AND s."deletedAt" IS NULL
    UNION ALL
    -- Clôture automatique. En retard : immédiatement, pour rattraper un appel perdu
    SELECT CASE
             WHEN greatest(s."endTime", se."checkIn") + make_interval(mins => 120 + r.minutes) > c.now
               THEN greatest(s."endTime", se."checkIn") + make_interval(mins => 120 + r.minutes)
             WHEN p_include_overdue THEN c.now
           END
    FROM "Session" se
    JOIN "Schedule" s ON s.id = se."scheduleId"
    CROSS JOIN retries r
    CROSS JOIN clock c
    WHERE se.status = 'ACTIVE' AND s."deletedAt" IS NULL
  )
  SELECT min(i.at) FROM instants i, clock c
  WHERE i.at > c.now OR (p_include_overdue AND i.at = c.now)
$$;

-- Programme (ou retire) l'unique job.
CREATE OR REPLACE FUNCTION public.arm_session_notifications(p_include_overdue boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_at timestamp;
  v_fire timestamp;
BEGIN
  -- Deux écritures simultanées ne doivent pas s'écraser
  PERFORM pg_advisory_xact_lock(hashtext('session-notifications'));
  v_at := next_session_notification_at(p_include_overdue);

  IF v_at IS NULL THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'session-notifications';
    RETURN;
  END IF;

  -- pg_cron travaille à la minute : arrondi supérieur, jamais dans le passé
  v_at := greatest(v_at, (clock_timestamp() AT TIME ZONE 'UTC') + interval '10 seconds');
  v_fire := date_trunc('minute', v_at);
  IF v_fire < v_at THEN v_fire := v_fire + interval '1 minute'; END IF;

  PERFORM cron.schedule(
    'session-notifications',
    to_char(v_fire, 'FMMI FMHH24 FMDD FMMM') || ' *',
    'SELECT public.run_session_notifications()'
  );
END $$;

-- Exécuté à l'échéance : appelle l'application puis vise l'échéance suivante.
CREATE OR REPLACE FUNCTION public.run_session_notifications()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM net.http_post(
    url := url.decrypted_secret || '/api/cron/notifications',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret.decrypted_secret)
  )
  FROM vault.decrypted_secrets AS url, vault.decrypted_secrets AS secret
  WHERE url.name = 'app_url' AND secret.name = 'cron_secret';

  PERFORM arm_session_notifications(false);
END $$;

CREATE OR REPLACE FUNCTION public.rearm_session_notifications()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM arm_session_notifications(true);
  RETURN NULL;
END $$;

CREATE OR REPLACE TRIGGER rearm_notifications_on_schedule
AFTER INSERT OR DELETE OR UPDATE OF "startTime", "endTime", status, confirmed, "deletedAt", "teacherId"
ON "Schedule" FOR EACH STATEMENT EXECUTE FUNCTION public.rearm_session_notifications();

CREATE OR REPLACE TRIGGER rearm_notifications_on_session
AFTER INSERT OR DELETE OR UPDATE OF status
ON "Session" FOR EACH STATEMENT EXECUTE FUNCTION public.rearm_session_notifications();

CREATE OR REPLACE TRIGGER rearm_notifications_on_preference
AFTER INSERT OR DELETE OR UPDATE OF "courseReminderDelay"
ON "NotificationPreference" FOR EACH STATEMENT EXECUTE FUNCTION public.rearm_session_notifications();

-- Filet local (aucun appel réseau sauf rattrapage) : relance la chaîne si une
-- échéance a été manquée, par exemple après un redémarrage de la base.
SELECT cron.schedule(
  'session-notifications-watchdog',
  '0 * * * *',
  'SELECT public.arm_session_notifications(true)'
);

-- Remplace l'ancien job « chaque minute » (même nom) au moment de l'application
SELECT public.arm_session_notifications(true);
