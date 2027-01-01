import type { UEType } from '@/generated/prisma/enums'

export const UE_TYPE_LABELS: Record<UEType, string> = {
  FONDAMENTALE: 'Fondamentale',
  COMPLEMENTAIRE: 'Complémentaire',
  APPROFONDISSEMENT: 'Approfondissement',
  SPECIALITE: 'Spécialité',
  TRANSVERSALE: 'Transversale',
  LIBRE: 'Libre',
}
