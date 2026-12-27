// Envoi du token FCM au serveur, sans répéter un envoi déjà accepté.
// Les attentes sont en millisecondes.

// Juste après la connexion, l'enregistrement de l'appareil peut ne pas être terminé
const RETRY_DELAYS = [2000, 8000];

export function createPushTokenSync(
  save: (token: string) => Promise<{ error?: string }>,
  wait = (delay: number) => new Promise<void>((resolve) => setTimeout(resolve, delay)),
) {
  // Mémoire propre à l'utilisateur, vidée à la déconnexion
  let sent: string | undefined;
  let generation = 0;

  return {
    reset() {
      sent = undefined;
      generation += 1;
    },

    async send(userId: string, token: string) {
      const key = `${userId}:${token}`;
      if (sent === key) return true;

      const current = generation;
      for (const delay of [0, ...RETRY_DELAYS]) {
        if (delay) await wait(delay);
        if (current !== generation) return false; // déconnecté entre-temps
        const result = await save(token);
        if (!result.error) {
          if (current === generation) sent = key;
          return true;
        }
      }
      return false;
    },
  };
}
