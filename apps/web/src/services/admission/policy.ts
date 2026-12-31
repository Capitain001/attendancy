// src/services/admission/policy.ts
export function isClassOpenForEnrollment(class_: {
  isActive: boolean
  deletedAt: Date | null
  academicYear: { isActive: boolean }
}) {
  return class_.isActive && !class_.deletedAt && class_.academicYear.isActive
}
