// Valeur d'une option du réglage. Délai en minutes ; null = désactivé.
export const toOptionValue = (delay: number | null) => (delay === null ? "off" : String(delay));

export const fromOptionValue = (value: string) => (value === "off" ? null : Number(value));

export const formatReminderDelay = (delay: number) =>
  delay === 60 ? "1 heure avant" : `${delay} minutes avant`;
