/** Heure « HH:mm » dans le fuseau de l'établissement (le serveur, lui, tourne en UTC). */
function formatTimeInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone }).format(date)
}

export function getCourseReminderMessage(
  courseName: string,
  startTime: Date,
  roomName: string,
  timeZone: string,
): string {
  return `${courseName} commence à ${formatTimeInZone(startTime, timeZone)}, salle ${roomName}.`
}

export function getClosingPromptMessage(courseName: string, rank: 1 | 2): string {
  return rank === 1
    ? `${courseName} est terminé. Validez les présences.`
    : `Rappel : les présences de ${courseName} ne sont pas encore validées.`
}

export function getAutoClosedMessage(courseName: string): string {
  return `${courseName} : séance clôturée automatiquement. Validez les présences.`
}

export function getAttendanceStatusMessage(status: 'PRESENT' | 'ABSENT' | 'EXCUSED'): string {
  if (status === 'PRESENT') return "Ta présence a été confirmée par l'enseignant."
  if (status === 'ABSENT') return 'Tu as été noté absent à ce cours.'
  return 'Ton absence à ce cours est excusée.'
}
