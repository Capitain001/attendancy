//apps/chat/src/lan/__tests__/lan-capabilities.test.ts
import { describe, expect, it } from 'vitest'
import type { PlatformCapabilities } from '../../native/platform-capabilities'
import {
  HOSTING_NOTE_TEXT,
  NO_LAN_CAPABILITIES,
  resolveHostingNote,
  resolveLanCapabilities,
} from '../lan-capabilities'

const desktop: PlatformCapabilities = {
  platform: 'desktop',
  canHost: true,
  canHostInBackground: true,
  hasKeepAliveService: false,
  requiresLocalNetworkPermission: false,
  discovery: ['beacon', 'manual'],
}
const android: PlatformCapabilities = { ...desktop, platform: 'android', hasKeepAliveService: true }
const ios: PlatformCapabilities = {
  platform: 'ios',
  canHost: false,
  canHostInBackground: false,
  hasKeepAliveService: false,
  requiresLocalNetworkPermission: true,
  discovery: ['manual'],
}

describe('capacités de la page LAN', () => {
  it('sans capacités (navigateur, lecture en cours) : rien n\'est proposé', () => {
    expect(resolveLanCapabilities(null)).toEqual(NO_LAN_CAPABILITIES)
  })

  it('bureau : héberge, recherche, note de pare-feu', () => {
    expect(resolveLanCapabilities(desktop)).toEqual({ canHost: true, canDiscover: true, hostingNote: 'firewall' })
  })

  it('Android : héberge, recherche, note du service de maintien', () => {
    expect(resolveLanCapabilities(android)).toEqual({ canHost: true, canDiscover: true, hostingNote: 'keepAlive' })
  })

  it('iOS aujourd\'hui : ni héberger ni rechercher, aucune note d\'hébergement', () => {
    expect(resolveLanCapabilities(ios)).toEqual({ canHost: false, canDiscover: false, hostingNote: null })
  })

  it('iOS une fois l\'hébergement ouvert : seulement au premier plan', () => {
    expect(resolveLanCapabilities({ ...ios, canHost: true })).toEqual({
      canHost: true,
      canDiscover: false,
      hostingNote: 'foregroundOnly',
    })
    expect(resolveHostingNote({ ...ios, canHost: true })).toBe('foregroundOnly')
  })

  it('la recherche suit la stratégie de balise, pas la plateforme', () => {
    expect(resolveLanCapabilities({ ...desktop, discovery: ['manual'] }).canDiscover).toBe(false)
  })

  it('chaque note a son texte, et celle d\'iOS parle du premier plan', () => {
    for (const text of Object.values(HOSTING_NOTE_TEXT)) expect(text.length).toBeGreaterThan(0)
    expect(HOSTING_NOTE_TEXT.foregroundOnly).toContain('premier plan')
  })
})
