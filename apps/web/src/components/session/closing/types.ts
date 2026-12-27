// src/components/session/closing/types.ts

/** Étudiant attendu à la séance, tel que l'écran de clôture en a besoin. */
export interface ClosingStudent {
  studentId: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  attendanceId: string | null;
  status: string | null;
  note: string;
  permissionReason: string | null;
}

/** Séance qui se termine, pour situer le prof avant la liste. */
export interface ClosingSchedule {
  courseName: string;
  startTime: Date | string;
  endTime: Date | string;
  /** Démarrage réel par le prof. */
  checkIn: Date | string | null;
  /** Close par le système : le prof n'a plus qu'à valider les présences. */
  endedAutomatically?: boolean;
}

export interface ClosingChoices {
  presentStudentIds: string[];
  notes: { studentId: string; note: string }[];
}
