//apps/chat/src/lan/__tests__/local-network-notice.test.ts
import { describe, expect, it } from 'vitest'
import { describeLocalNetworkNotice } from '../local-network-notice'

const SETTINGS_PATH = 'Réglages > Attendancy Chat > Réseau local'

describe('avis sur l\'autorisation réseau local', () => {
  it('ne dit rien quand elle est sans objet ou accordée', () => {
    expect(describeLocalNetworkNotice('notRequired')).toBeNull()
    expect(describeLocalNetworkNotice('granted')).toBeNull()
  })

  it('explique où l\'autoriser quand l\'état est inconnu, sans en faire une erreur', () => {
    const notice = describeLocalNetworkNotice('unknown')
    expect(notice?.tone).toBe('info')
    expect(notice?.text).toContain(SETTINGS_PATH)
  })

  it('signale le refus comme une erreur, avec le chemin des réglages', () => {
    const notice = describeLocalNetworkNotice('denied')
    expect(notice?.tone).toBe('error')
    expect(notice?.text).toContain(SETTINGS_PATH)
  })
})
