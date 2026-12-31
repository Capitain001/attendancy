// src/services/class-code/utils.ts
// Serveur uniquement (node:crypto) : ne pas ré-exporter depuis index.ts.
import { randomInt } from 'node:crypto'
import { CLASS_CODE_ALPHABET, CLASS_CODE_LENGTH, CLASS_CODE_OPEN_DAYS } from './constants'

export function generateClassCode() {
  return Array.from({ length: CLASS_CODE_LENGTH }, () =>
    CLASS_CODE_ALPHABET[randomInt(CLASS_CODE_ALPHABET.length)],
  ).join('')
}

export function computeClassCodeOpenUntil(now: Date) {
  return new Date(now.getTime() + CLASS_CODE_OPEN_DAYS * 86_400_000)
}
