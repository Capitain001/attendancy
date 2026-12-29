// src/data/mocks/mock.evaluation.ts
import { EvaluationType, GradeStatus } from "@/generated/prisma/browser";
import type { GetTeacherStudentEvaluationsDto } from "@/services/evaluation";

/**
 * Mock statique pour `getTeacherStudentEvaluationsAction`.
 * Couvre les différents types d'évaluations et statuts de notes
 * (GRADED, ABSENT, EXCUSED, PENDING, et évaluation sans note saisie).
 */
export const mockGetTeacherStudentEvaluations: GetTeacherStudentEvaluationsDto = [
  {
    id: "mock-eval-1",
    courseId: "mock-course-1",
    type: EvaluationType.EXAMEN,
    title: "Examen de mi-semestre",
    coefficient: 3,
    maxScore: 20,
    datedAt: new Date("2026-12-20T09:00:00.000Z"),
    grades: [
      {
        status: GradeStatus.GRADED,
        score: 14.5,
        comment: "Bon raisonnement d'ensemble.",
      },
    ],
  },
  {
    id: "mock-eval-2",
    courseId: "mock-course-1",
    type: EvaluationType.DEVOIR,
    title: "Devoir surveillé n°2",
    coefficient: 2,
    maxScore: 20,
    datedAt: new Date("2026-12-12T14:00:00.000Z"),
    grades: [
      {
        status: GradeStatus.ABSENT,
        score: null,
        comment: null,
      },
    ],
  },
  {
    id: "mock-eval-3",
    courseId: "mock-course-1",
    type: EvaluationType.PROJET,
    title: "Mini-projet pratique",
    coefficient: 2,
    maxScore: 20,
    datedAt: new Date("2026-12-04T10:00:00.000Z"),
    grades: [
      {
        status: GradeStatus.GRADED,
        score: 16,
        comment: "Travail soigné.",
      },
    ],
  },
  {
    id: "mock-eval-4",
    courseId: "mock-course-1",
    type: EvaluationType.DEVOIR,
    title: "Interrogation écrite",
    coefficient: 1,
    maxScore: 10,
    datedAt: new Date("2026-11-26T08:30:00.000Z"),
    grades: [
      {
        status: GradeStatus.EXCUSED,
        score: null,
        comment: "Dispense médicale",
      },
    ],
  },
  {
    id: "mock-eval-5",
    courseId: "mock-course-1",
    type: EvaluationType.PARTICIPATION,
    title: "Participation orale",
    coefficient: 1,
    maxScore: 20,
    datedAt: new Date("2026-11-18T11:00:00.000Z"),
    grades: [
      {
        status: GradeStatus.PENDING,
        score: null,
        comment: null,
      },
    ],
  },
  {
    id: "mock-eval-6",
    courseId: "mock-course-1",
    type: EvaluationType.DEVOIR,
    title: "Devoir maison n°1",
    coefficient: 1,
    maxScore: 20,
    datedAt: new Date("2026-11-10T10:00:00.000Z"),
    grades: [],
  },
];
