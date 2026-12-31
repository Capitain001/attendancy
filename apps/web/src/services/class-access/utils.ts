// src/services/class-access/utils.ts
// Serveur uniquement (node:crypto) : ne pas ré-exporter depuis index.ts.
import { randomInt } from 'node:crypto'
import { CLASS_ACCESS_ALPHABET, CLASS_ACCESS_LENGTH, CLASS_ACCESS_OPEN_DAYS } from './constants'

export function generateClassAccess() {
  return Array.from({ length: CLASS_ACCESS_LENGTH }, () =>
    CLASS_ACCESS_ALPHABET[randomInt(CLASS_ACCESS_ALPHABET.length)],
  ).join('')
}

export function computeClassAccessOpenUntil(now: Date) {
  return new Date(now.getTime() + CLASS_ACCESS_OPEN_DAYS * 86_400_000)
}
