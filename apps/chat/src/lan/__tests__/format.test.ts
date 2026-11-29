//apps\chat\src\lan\__tests__\format.test.ts
import { describe, expect, it } from 'vitest'
import { describeEvent, formatLatency, reasonLabel } from '../format'

describe('inspecteur : textes', () => {
  it('traduit les codes connus et affiche les autres tels quels', () => {
    expect(reasonLabel('not_member')).toBe('accès refusé à ce salon')
    expect(reasonLabel('code_inedit')).toBe('code_inedit')
  })

  it('décrit chaque événement avec une marque de gravité', () => {
    expect(describeEvent({ kind: 'connecting', attempt: 0 })).toEqual({ mark: '·', text: 'Connexion…' })
    expect(describeEvent({ kind: 'connecting', attempt: 2 }).text).toBe('Nouvelle tentative (2)')
    expect(describeEvent({ kind: 'welcome', backlog: 3, omitted: 2, peers: 4 }).text).toBe(
      'Bienvenue : 3 message(s) rattrapé(s), 2 plus ancien(s) non reçu(s), 4 appareil(s) connecté(s)',
    )
    expect(describeEvent({ kind: 'welcome', backlog: 0, omitted: 0, peers: null }).text).toBe(
      'Bienvenue : 0 message(s) rattrapé(s)',
    )
    expect(describeEvent({ kind: 'reject', reason: 'rate_limited', id: 'm', retryAfter: 500 })).toEqual({
      mark: '!',
      text: 'Refus du relais : trop de messages à la suite, réessayer dans 500 ms',
    })
    expect(describeEvent({ kind: 'dropped', cause: 'silence' }).text).toBe('Relais silencieux : connexion abandonnée')
    expect(describeEvent({ kind: 'dropped', cause: 'closed' }).text).toBe('Connexion perdue')
    expect(describeEvent({ kind: 'reconnect', attempt: 1, delay: 500 }).text).toBe('Reconnexion n°1 dans 500 ms')
    expect(describeEvent({ kind: 'fatal', reason: 'bad_token' })).toEqual({ mark: '✕', text: 'Refus définitif : jeton refusé' })
    expect(describeEvent({ kind: 'snapshot', count: 5 }).text).toBe('Historique du relais lu : 5 message(s)')
    expect(describeEvent({ kind: 'resync' }).mark).toBe('!')
    expect(describeEvent({ kind: 'ack', id: 'm', latency: 12 }).text).toBe('Message confirmé en 12 ms')
    expect(describeEvent({ kind: 'failed', id: 'm', reason: 'not_connected' })).toEqual({
      mark: '✕',
      text: 'Message refusé : non connecté',
    })
  })

  it('marque l\'état fermé avec une cause comme un échec', () => {
    expect(describeEvent({ kind: 'status', status: 'closed', failure: 'bad_token' })).toEqual({
      mark: '✕',
      text: 'État : fermé (jeton refusé)',
    })
    expect(describeEvent({ kind: 'status', status: 'connected', failure: null }).mark).toBe('·')
  })

  it('affiche un tiret sans mesure de latence', () => {
    expect(formatLatency(null)).toBe('–')
    expect(formatLatency(42)).toBe('42 ms')
  })
})
