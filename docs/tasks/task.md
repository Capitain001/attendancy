brique 5 (partie TS) livrée. 

**Correction à mon patch précédent de `LanPage.tsx`.** J'y avais mis `{canDiscover && <LocalNetworkNotice />}`. Avec les capacités, `canDiscover` est faux sur iOS, donc l'avis « réseau local » ne se serait jamais affiché là où il sert. Le patch de `LanPage` ci-dessous le rend inconditionnel : hors de l'app Tauri, le hook garde `notRequired`, donc rien ne s'affiche.

Les patchs supposent que vos patchs de la brique 6 sont appliqués. Les numéros de ligne sont indicatifs, le contexte fait foi.

## Rust

```diff
--- a/apps/chat/src-tauri/src/platform/capabilities.rs
+++ b/apps/chat/src-tauri/src/platform/capabilities.rs
@@ -29,4 +29,7 @@
 pub struct PlatformCapabilities {
     pub platform: PlatformKind,
+    /// L'appareil peut ouvrir un salon (héberger le relais). C'est l'interrupteur unique de
+    /// l'hébergement par plateforme : l'interface n'en déduit rien d'autre.
+    pub can_host: bool,
     /// Le relais continue de tourner quand l'application n'est plus au premier plan
     pub can_host_in_background: bool,
@@ -43,4 +46,5 @@
         PlatformKind::Desktop => PlatformCapabilities {
             platform,
+            can_host: true,
             can_host_in_background: true,
             has_keep_alive_service: false,
@@ -50,4 +54,5 @@
         PlatformKind::Android => PlatformCapabilities {
             platform,
+            can_host: true,
             can_host_in_background: true,
             has_keep_alive_service: true,
@@ -60,4 +65,6 @@
         PlatformKind::Ios => PlatformCapabilities {
             platform,
+            // Fermé tant que l'hébergement n'est pas validé sur iPhone réel : passer à `true` ensuite
+            can_host: false,
             can_host_in_background: false,
             has_keep_alive_service: false,
@@ -86,4 +93,11 @@
     }
 
+    #[test]
+    fn seul_ios_ne_peut_pas_encore_heberger() {
+        assert!(capabilities_of(PlatformKind::Desktop).can_host);
+        assert!(capabilities_of(PlatformKind::Android).can_host);
+        assert!(!capabilities_of(PlatformKind::Ios).can_host);
+    }
+
     #[test]
     fn seul_android_a_un_service_de_maintien() {
@@ -112,4 +125,5 @@
         assert_eq!(v["platform"], "ios");
+        assert_eq!(v["canHost"], false);
         assert_eq!(v["canHostInBackground"], false);
         assert_eq!(v["hasKeepAliveService"], false);
```

## TypeScript

```diff
--- a/apps/chat/src/native/platform-capabilities.ts
+++ b/apps/chat/src/native/platform-capabilities.ts
@@ -13,3 +13,5 @@
 export type PlatformCapabilities = {
   platform: PlatformKind
+  // L'appareil peut ouvrir un salon (héberger le relais)
+  canHost: boolean
   // Le relais continue de tourner quand l'application n'est plus au premier plan
```

```ts
//apps/chat/src/lan/lan-capabilities.ts
import type { PlatformCapabilities } from '../native/platform-capabilities'

// Ce que la page /lan propose, déduit des capacités de la plateforme (couche native) : aucune
// détection par navigateur. Pur : testable sur des capacités écrites à la main.

// Ce que l'hôte doit savoir pendant qu'il héberge :
// keepAlive : le salon reste ouvert en arrière-plan (service de premier plan Android) ;
// firewall : le salon tourne tant que l'application tourne, le pare-feu peut gêner (bureau) ;
// foregroundOnly : le salon s'arrête quand l'application quitte le premier plan (iOS)
export type HostingNote = 'keepAlive' | 'firewall' | 'foregroundOnly'

export type LanCapabilities = {
  canHost: boolean
  // La recherche automatique passe par la balise UDP : la stratégie `beacon` doit être disponible
  // (Bonjour s'ajoutera ici quand elle sera branchée)
  canDiscover: boolean
  // null si l'hébergement est impossible
  hostingNote: HostingNote | null
}

// Sans capacités (navigateur seul, ou lecture pas encore revenue) : rien n'est proposé
export const NO_LAN_CAPABILITIES: LanCapabilities = { canHost: false, canDiscover: false, hostingNote: null }

export const HOSTING_NOTE_TEXT: Record<HostingNote, string> = {
  keepAlive:
    "Le salon reste ouvert en arrière-plan tant qu'il n'est pas fermé. Une notification l'indique si les notifications sont autorisées.",
  firewall:
    "Si personne ne parvient à se connecter, autorisez l'application dans le pare-feu Windows (réseau privé).",
  foregroundOnly:
    "Gardez l'application au premier plan : sur iPhone et iPad, le salon s'arrête quand l'application passe en arrière-plan.",
}

export function resolveHostingNote(platform: PlatformCapabilities): HostingNote | null {
  if (!platform.canHost) return null
  if (platform.hasKeepAliveService) return 'keepAlive'
  if (platform.canHostInBackground) return 'firewall'
  return 'foregroundOnly'
}

export function resolveLanCapabilities(platform: PlatformCapabilities | null): LanCapabilities {
  if (!platform) return NO_LAN_CAPABILITIES
  return {
    canHost: platform.canHost,
    canDiscover: platform.discovery.includes('beacon'),
    hostingNote: resolveHostingNote(platform),
  }
}
```

```ts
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
```

```diff
--- a/apps/chat/src/lan/session.ts
+++ b/apps/chat/src/lan/session.ts
@@ -12,5 +12,7 @@
 import { startDiscovery } from '../native/discovery'
 import { tauriHostBridge, tauriHostPeers, tauriHostStart, tauriHub } from '../native/host'
+import { tauriPlatformCapabilities } from '../native/platform-capabilities'
 import { ROOM_ID, ROOM_PORT, ROOM_SESSION_ID, ROOM_TOKEN } from './constants'
 import { createDiscoveryController, DISCOVERY_IDLE, type DiscoveryState } from './discovery-controller'
+import { NO_LAN_CAPABILITIES, resolveLanCapabilities, type LanCapabilities } from './lan-capabilities'
 import { storeLastAddress, type LanIdentity } from './local-prefs'
@@ -37,3 +39,5 @@
   // Salons trouvés sur le réseau (balise UDP) : seulement quand rien n'est ouvert
   discovery: DiscoveryState
+  // Ce que la plateforme permet (héberger, rechercher), lu auprès de la couche native
+  capabilities: LanCapabilities
 }
@@ -48,14 +52,6 @@
   foreignRelay: false,
   discovery: DISCOVERY_IDLE,
+  capabilities: NO_LAN_CAPABILITIES,
 }
 
-// Héberger demande le relais natif (application Tauri). Android : au premier plan seulement pour
-// l'instant (le service de premier plan vient ensuite). iOS : pas encore construit.
-const userAgent = navigator.userAgent
-export const isAndroid = /Android/i.test(userAgent)
-export const canHost = isTauri() && !/iPhone|iPad|iPod/i.test(userAgent)
-
-// La recherche automatique passe par la couche native (UDP) : indisponible dans un navigateur
-export const canDiscover = isTauri()
-
 // Rafraîchissement du nombre de pairs côté hôte, en millisecondes
@@ -75,4 +71,20 @@
 }
 export const getSession = () => state
+
+// Ce que la plateforme permet (héberger, rechercher, note d'hébergement) vient de la couche
+// native, pas du navigateur. Lu une fois pour la vie de l'application ; hors de l'app Tauri,
+// ou si la lecture échoue, rien n'est proposé.
+let capabilitiesLoading: Promise<void> | undefined
+
+function ensureCapabilities(): Promise<void> {
+  if (!capabilitiesLoading) {
+    capabilitiesLoading = isTauri()
+      ? tauriPlatformCapabilities()
+          .then((platform) => set({ capabilities: resolveLanCapabilities(platform) }))
+          .catch(() => {})
+      : Promise.resolve()
+  }
+  return capabilitiesLoading
+}
+void ensureCapabilities()
 
 // Erreur de la couche native ({ code, message }) ou exception quelconque
@@ -118,3 +130,3 @@
   if (state.phase !== 'idle') return
-  if (!canHost) {
+  if (!state.capabilities.canHost) {
     set({ problem: { code: 'desktop_only', message: "Héberger un salon n'est possible que dans l'application (bureau ou Android)." } })
@@ -233,4 +245,5 @@
 async function inspectRelay(identity: LanIdentity) {
-  if (!canHost || state.phase !== 'idle') return
+  await ensureCapabilities()
+  if (!state.capabilities.canHost || state.phase !== 'idle') return
   try {
@@ -258,3 +271,3 @@
   discover: () => {
-    if (canDiscover) discovery.begin()
+    if (state.capabilities.canDiscover) discovery.begin()
   },
```

```diff
--- a/apps/chat/src/lan/LanPage.tsx
+++ b/apps/chat/src/lan/LanPage.tsx
@@ -10,6 +10,7 @@
 import { LanTimeline } from './LanTimeline'
+import { HOSTING_NOTE_TEXT, type HostingNote } from './lan-capabilities'
 import { LocalNetworkNotice } from './LocalNetworkNotice'
 import { initialName, readLastAddress, resolveIdentity } from './local-prefs'
 import { tauriKeepAliveStatus, tauriOpenBatterySettings, type KeepAliveStatus } from '../native/keepalive'
-import { canDiscover, canHost, isAndroid, lanSession, type LanSessionState } from './session'
+import { lanSession, type LanSessionState } from './session'
 import { useLanSession, useRoomState } from './useLan'
@@ -38,7 +39,8 @@
   // s'arrête à l'ouverture ou à l'adhésion d'un salon, et à la sortie de la page.
   const phase = session.phase
+  const canDiscover = session.capabilities.canDiscover
   useEffect(() => {
-    if (phase !== 'idle') return
+    if (phase !== 'idle' || !canDiscover) return
     lanSession.discover()
     return () => lanSession.stopDiscovery()
-  }, [phase])
+  }, [phase, canDiscover])
@@ -99,4 +101,5 @@
   const active = session.phase === 'active'
   const busy = session.phase === 'starting'
+  const { canHost, canDiscover, hostingNote } = session.capabilities
 
   function join(e: FormEvent) {
@@ -118,4 +121,4 @@
       {!active && (
         <>
-          {canDiscover && <LocalNetworkNotice />}
+          <LocalNetworkNotice />
           {canHost && (
@@ -192,17 +195,3 @@
                 ))}
               </ul>
-              {isAndroid ? (
-                <>
-                  <p className={cn(typography.xsmall, 'text-foreground/60')}>
-                    Le salon reste ouvert en arrière-plan tant qu&apos;il n&apos;est pas fermé. Une notification l&apos;indique si
-                    les notifications sont autorisées.
-                  </p>
-                  <KeepAliveNotice />
-                </>
-              ) : (
-                <p className={cn(typography.xsmall, 'text-foreground/60')}>
-                  Si personne ne parvient à se connecter, autorisez l&apos;application dans le pare-feu Windows
-                  (réseau privé).
-                </p>
-              )}
+              <HostingNoteSection note={hostingNote} />
             </>
           ) : (
@@ -330,4 +319,15 @@
 }
 
+// Ce que l'hôte doit savoir pendant qu'il héberge : le texte vient de la plateforme (capacités)
+function HostingNoteSection({ note }: { note: HostingNote | null }) {
+  if (!note) return null
+  return (
+    <>
+      <p className={cn(typography.xsmall, 'text-foreground/60')}>{HOSTING_NOTE_TEXT[note]}</p>
+      {note === 'keepAlive' && <KeepAliveNotice />}
+    </>
+  )
+}
+
 function KeepAliveNotice() {
```

```diff
--- a/apps/chat/src/lan/MUTATIONS.md
+++ b/apps/chat/src/lan/MUTATIONS.md
@@ -212,1 +212,12 @@
 | N3 | `local-network-notice.ts` | Déplacer `case 'granted':` hors du `return null` (l'accès accordé affiche un avis) | `ne dit rien quand elle est sans objet ou accordée` | `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts` |
+
+---
+
+## 10. `lan-capabilities.ts` (iOS — Brique 5 : capacités de la page LAN)
+
+| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
+|---|---|---|---|---|
+| H1 | `lan-capabilities.ts` | Dans `resolveHostingNote`, retirer `if (!platform.canHost) return null` | `iOS aujourd'hui : ni héberger ni rechercher, aucune note d'hébergement` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
+| H2 | `lan-capabilities.ts` | Dans `resolveHostingNote`, retirer la ligne `if (platform.hasKeepAliveService) return 'keepAlive'` | `Android : héberge, recherche, note du service de maintien` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
+| H3 | `lan-capabilities.ts` | Dans `resolveLanCapabilities`, remplacer `platform.discovery.includes('beacon')` par `true` | `iOS aujourd'hui : ni héberger ni rechercher, aucune note d'hébergement`, `la recherche suit la stratégie de balise, pas la plateforme` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
+| H4 | `lan-capabilities.ts` | Dans `resolveLanCapabilities`, remplacer `canHost: platform.canHost` par `canHost: true` | `iOS aujourd'hui : ni héberger ni rechercher, aucune note d'hébergement` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
+| H5 | `lan-capabilities.ts` | Dans `resolveHostingNote`, remplacer le dernier `return 'foregroundOnly'` par `return 'firewall'` | `iOS une fois l'hébergement ouvert : seulement au premier plan` | `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts` |
```

## Vérification chez vous

- `cargo test -p attendancy-chat` (capacités et commandes).
- `bun x vitest run apps/chat/src/lan/__tests__/lan-capabilities.test.ts`.
- `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts`.
- Un lancement de l'app sur PC et Android pour confirmer que « Héberger » et « Salons trouvés » apparaissent après un court instant, et que la note d'hébergement est la même qu'avant.


## À savoir [acter]

- `lan_host_start` appelle `keepalive.start()`, sans effet hors Android : rien à changer côté Rust pour l'hébergement iOS le jour où `can_host` passera à `true`.
- Le texte d'erreur `desktop_only` (« bureau ou Android ») reste exact tant qu'iOS ne peut pas héberger. Je l'adapterai en même temps que l'ouverture de `can_host`.

