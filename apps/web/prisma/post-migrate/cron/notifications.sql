-- ─── Déclencheur des notifications de séance ────────────────────────────────
-- TEST_DB_SKIP : dépend de pg_cron, pg_net et Vault (gérés par Supabase).
-- pg_cron appelle l'application chaque minute. Prérequis, une fois par environnement,
-- dans Supabase Vault (jamais dans le dépôt) :
--   select vault.create_secret('https://<domaine-de-l-app>', 'app_url');
--   select vault.create_secret('<même valeur que CRON_SECRET>', 'cron_secret');
-- Sans ces secrets, le job ne fait rien.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'session-notifications',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := url.decrypted_secret || '/api/cron/notifications',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret.decrypted_secret)
  )
  FROM vault.decrypted_secrets AS url, vault.decrypted_secrets AS secret
  WHERE url.name = 'app_url' AND secret.name = 'cron_secret'
  $$
);
