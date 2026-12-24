// src/app/test/closing/mock-closing-data.ts
import type { AttendanceRow } from "@/components/session/attendance-list/helpers/buildAttendanceRows";
import type { ClosingChoices, ClosingSchedule, ClosingStudent } from "@/components/session/closing/types";
import type { SessionAttendanceReportData } from "@/lib/export/session-attendance/pdf";

const NAMES: [string, string][] = [
  ["Koffi", "Mensah"], ["Afi", "Lawson"], ["Kodjo", "Adote"], ["Ablavi", "Amegan"],
  ["Yao", "Agbeko"], ["Akossiwa", "Foli-Bebe"], ["Komivi", "Gbedema"], ["Essi", "Ahiable"],
  ["Blandine", "Kpodar"], ["Marie-Chantal", "Agbodjan-Mensa"], ["Emmanuel", "Dogbe"], ["Sena", "Amouzou"],
  ["Amina", "Traoré"], ["Komi", "Attiogbe"], ["Delphine", "Kouassi"], ["Edem", "Tettekpoe-Sodji"],
];

// Photo fictive locale : aucune requête réseau.
function mockPhoto(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="hsl(${hue} 35% 78%)"/><circle cx="50" cy="38" r="18" fill="hsl(${hue} 30% 38%)"/><path d="M14 100c4-26 18-36 36-36s32 10 36 36z" fill="hsl(${hue} 30% 38%)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export const MOCK_SCHEDULE: ClosingSchedule = {
  courseName: "Algorithmique et structures de données",
  startTime: new Date(2026, 11, 22, 8, 0),
  endTime: new Date(2026, 11, 22, 10, 0),
  checkIn: new Date(2026, 11, 22, 8, 12),
};

const PERMISSIONS: Record<number, string> = {
  8: "Rendez-vous médical, certificat remis à la scolarité.",
  11: "Représente l'université à un concours.",
};

// Un étudiant sur trois n'a pas scanné ; un sur quatre n'a pas de photo ; deux sont excusés.
export const MOCK_STUDENTS: ClosingStudent[] = NAMES.map(([firstName, lastName], i) => {
  const isExcused = i in PERMISSIONS;
  const hasScanned = !isExcused && i % 3 !== 2;
  return {
    studentId: `student-${i}`,
    firstName,
    lastName,
    avatarUrl: i % 4 === 1 ? null : mockPhoto((i * 47) % 360),
    attendanceId: hasScanned ? `attendance-${i}` : null,
    status: isExcused ? "EXCUSED" : hasScanned ? "PENDING" : null,
    note: i === 5 ? "A prévenu de son absence." : "",
    permissionReason: PERMISSIONS[i] ?? null,
  };
});

export const MOCK_ROWS: AttendanceRow[] = MOCK_STUDENTS.flatMap((student, i) =>
  student.attendanceId
    ? [{
        id: student.attendanceId,
        name: `${student.firstName} ${student.lastName}`,
        status: "PENDING" as const,
        recordedAt: new Date(2026, 11, 22, 8, i),
      }]
    : [],
);

/** Récapitulatif fictif cohérent avec les choix faits à l'écran. */
export function buildMockReport(excludedIds: ReadonlySet<string>, { presentStudentIds }: ClosingChoices): SessionAttendanceReportData {
  const attendances = MOCK_STUDENTS.map((student) => {
    const isPresent =
      presentStudentIds.includes(student.studentId) ||
      (student.status === "PENDING" && !excludedIds.has(student.attendanceId ?? ""));
    const status = student.status === "EXCUSED" ? ("EXCUSED" as const) : isPresent ? ("PRESENT" as const) : ("ABSENT" as const);
    return {
      id: student.studentId,
      status,
      recordedAt: MOCK_SCHEDULE.startTime,
      notes: student.note || null,
      student: { id: student.studentId, firstName: student.firstName ?? "", lastName: student.lastName ?? "", email: "etudiant@exemple.tg" },
    };
  });
  const count = (status: string) => attendances.filter((attendance) => attendance.status === status).length;
  const present = count("PRESENT");
  const total = attendances.length;

  return {
    schedule: {
      id: "schedule-test",
      teacherId: "teacher-test",
      startTime: MOCK_SCHEDULE.startTime,
      endTime: MOCK_SCHEDULE.endTime,
      scheduleType: "COURSE",
      status: "COMPLETED",
      notes: null,
      courseName: MOCK_SCHEDULE.courseName,
      courseCode: "ALGO",
      roomName: "Amphi B",
      className: "Licence 2 Informatique",
      classLevel: "L2",
      groupName: null,
      teacher: { firstName: "Prof", lastName: "Test", email: "prof@exemple.tg" },
    },
    organization: { name: "Université test", logo: null },
    session: {
      id: "session-test",
      status: "COMPLETED",
      checkIn: MOCK_SCHEDULE.checkIn,
      checkOut: MOCK_SCHEDULE.endTime,
      durationMinutes: 108,
      isLate: true,
    },
    summary: { total, attended: present, rate: Math.round((present / total) * 100), present, late: 0, absent: count("ABSENT"), excused: count("EXCUSED") },
    attendances,
  };
}
