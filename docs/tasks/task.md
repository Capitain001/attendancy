Brique 6 préparée côté Rust et TypeScript, sans Swift. 

fichiers complets pour les nouveaux fichiers, patchs (en `git apply`) pour les fichiers existants. Les numéros de ligne des patchs sont indicatifs, le contexte fait foi.

## Écarts par rapport au plan

- **Pas de variante `LanError::LocalNetworkDenied`.** Aucun code Rust ne peut observer le refus : iOS le masque en échec réseau ordinaire. La variante serait morte jusqu'au plugin Swift (brique 6 native, Mac requis). À la place, un état explicite `LocalNetworkAccess` : `notRequired` hors iOS, `unknown` sur iOS pour l'instant, puis `granted` / `denied` quand le plugin natif existera.
- **Message d'interface statique** : il s'affiche seulement sur iOS (état `unknown`) et indique où autoriser l'accès. Je ne déduis pas le refus d'une connexion qui échoue, ce serait faux.
- **Pas touché** : `session.ts` contient `canHost = isTauri() && !/iPhone|iPad|iPod/i.test(userAgent)`, qui interdit d'héberger sur iPhone par détection du navigateur. C'est exactement ce que le descripteur de capacités doit remplacer, à la brique 5, avec `isAndroid`.

## Rust

```rust
//apps/chat/src-tauri/src/platform/local_network.rs
use serde::Serialize;

use super::capabilities::PlatformCapabilities;

/// État de l'autorisation « réseau local » du système.
/// `NotRequired` : la plateforme ne la demande pas (bureau, Android).
/// `Unknown` : elle est demandée et personne ne sait encore ce que l'utilisateur a répondu
/// (iOS ne l'expose pas directement : seule la couche native pourra le lire).
/// `Granted` / `Denied` : rendus par la couche native iOS (brique à venir, Mac requis).
#[allow(dead_code)] // `Granted` et `Denied` ne sont construits que par la couche native iOS à venir
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LocalNetworkAccess {
    NotRequired,
    Unknown,
    Granted,
    Denied,
}

/// État de départ d'une plateforme, avant toute lecture native.
pub fn local_network_access_of(capabilities: &PlatformCapabilities) -> LocalNetworkAccess {
    if capabilities.requires_local_network_permission {
        LocalNetworkAccess::Unknown
    } else {
        LocalNetworkAccess::NotRequired
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::capabilities::{capabilities_of, PlatformKind};

    #[test]
    fn le_bureau_et_android_n_ont_pas_d_autorisation_a_demander() {
        for platform in [PlatformKind::Desktop, PlatformKind::Android] {
            assert_eq!(
                local_network_access_of(&capabilities_of(platform)),
                LocalNetworkAccess::NotRequired
            );
        }
    }

    #[test]
    fn ios_commence_inconnu() {
        assert_eq!(
            local_network_access_of(&capabilities_of(PlatformKind::Ios)),
            LocalNetworkAccess::Unknown
        );
    }

    #[test]
    fn l_etat_s_ecrit_en_camel_case() {
        let ecrit = |a: LocalNetworkAccess| serde_json::to_value(a).unwrap();
        assert_eq!(ecrit(LocalNetworkAccess::NotRequired), "notRequired");
        assert_eq!(ecrit(LocalNetworkAccess::Unknown), "unknown");
        assert_eq!(ecrit(LocalNetworkAccess::Granted), "granted");
        assert_eq!(ecrit(LocalNetworkAccess::Denied), "denied");
    }
}
```

```diff
--- a/apps/chat/src-tauri/src/platform/mod.rs
+++ b/apps/chat/src-tauri/src/platform/mod.rs
@@ -4,4 +4,6 @@
 //   - capabilities : ce que la plateforme sait faire (lu par l'interface, jamais deviné côté TS)
 //   - keepalive    : maintien en vie du relais (service de premier plan Android, sans effet ailleurs)
+//   - local_network : état de l'autorisation « réseau local » (iOS ; sans objet ailleurs)
 pub mod capabilities;
 pub mod keepalive;
+pub mod local_network;
```

```diff
--- a/apps/chat/src-tauri/src/lan.rs
+++ b/apps/chat/src-tauri/src/lan.rs
@@ -4,4 +4,5 @@
 
 use crate::platform::capabilities::{capabilities_of, current_platform, PlatformCapabilities};
 use crate::platform::keepalive::{KeepAlive, KeepAliveStatus};
+use crate::platform::local_network::{local_network_access_of, LocalNetworkAccess};
 use chat_relay::{
@@ -330,5 +331,12 @@
 pub fn lan_platform_capabilities() -> PlatformCapabilities {
     capabilities_of(current_platform())
 }
+
+/// Autorisation « réseau local » : `notRequired` hors iOS ; `unknown` sur iOS tant que la couche
+/// native ne la lit pas (plugin Swift à venir). Peut changer en cours de vie (réglages système) :
+/// l'interface la relit au retour au premier plan.
+#[tauri::command]
+pub fn lan_local_network_access() -> LocalNetworkAccess {
+    local_network_access_of(&capabilities_of(current_platform()))
+}
 
 /// Relais déjà ouvert (retour sur la page, rechargement) : on retrouve son code, son jeton et
@@ -520,4 +527,13 @@
     fn la_commande_de_capacites_rend_celles_de_la_plateforme_courante() {
         assert_eq!(lan_platform_capabilities(), capabilities_of(current_platform()));
     }
+
+    #[test]
+    fn la_commande_d_autorisation_est_sans_objet_hors_ios_et_inconnue_sur_ios() {
+        let attendu = if cfg!(target_os = "ios") {
+            LocalNetworkAccess::Unknown
+        } else {
+            LocalNetworkAccess::NotRequired
+        };
+        assert_eq!(lan_local_network_access(), attendu);
+    }
 }
```

```diff
--- a/apps/chat/src-tauri/src/lib.rs
+++ b/apps/chat/src-tauri/src/lib.rs
@@ -23,4 +23,5 @@
             lan::lan_keepalive_status,
             lan::lan_open_battery_settings,
             lan::lan_platform_capabilities,
+            lan::lan_local_network_access,
         ])
```

## TypeScript

```diff
--- a/apps/chat/src/native/platform-capabilities.ts
+++ b/apps/chat/src/native/platform-capabilities.ts
@@ -22,4 +22,11 @@
 }
 
 // Constante pour la vie du processus : à lire une fois
 export const tauriPlatformCapabilities = () => invoke<PlatformCapabilities>('lan_platform_capabilities')
+
+// Autorisation « réseau local » : `notRequired` hors iOS ; `unknown` sur iOS tant que la couche
+// native ne la lit pas ; `granted` / `denied` quand elle la rend (brique native à venir).
+// Peut changer en cours de vie : à relire au retour au premier plan.
+export type LocalNetworkAccess = 'notRequired' | 'unknown' | 'granted' | 'denied'
+
+export const tauriLocalNetworkAccess = () => invoke<LocalNetworkAccess>('lan_local_network_access')
```

```ts
//apps/chat/src/lan/local-network-notice.ts
import type { LocalNetworkAccess } from '../native/platform-capabilities'

// Avis sur l'autorisation « réseau local » (iOS). Pur : le texte dépend seulement de l'état,
// sans rien déduire d'une connexion qui échoue (un hôte éteint et un refus d'autorisation se
// ressemblent côté réseau).

export type LocalNetworkNoticeContent = {
  // info : à lire ; error : l'utilisateur doit agir
  tone: 'info' | 'error'
  text: string
}

const SETTINGS_PATH = 'Réglages > Attendancy Chat > Réseau local'

export function describeLocalNetworkNotice(access: LocalNetworkAccess): LocalNetworkNoticeContent | null {
  switch (access) {
    case 'notRequired':
    case 'granted':
      return null
    case 'unknown':
      return {
        tone: 'info',
        text: `Sur iPhone et iPad, l'application demande l'accès au réseau local à la première recherche. Si vous l'avez refusé, aucun salon n'est trouvé : autorisez-le dans ${SETTINGS_PATH}.`,
      }
    case 'denied':
      return {
        tone: 'error',
        text: `L'accès au réseau local est refusé : l'application ne peut ni trouver ni rejoindre un salon. Autorisez-le dans ${SETTINGS_PATH}, puis revenez ici.`,
      }
  }
}
```

```ts
//apps/chat/src/lan/useLocalNetworkAccess.ts
import { useEffect, useState } from 'react'
import { tauriLocalNetworkAccess, type LocalNetworkAccess } from '../native/platform-capabilities'

// Autorisation « réseau local » de l'appareil : lue à l'ouverture, puis au retour au premier
// plan (l'utilisateur peut la changer dans les réglages du système). `notRequired` tant que la
// lecture n'a pas répondu, et hors de l'app Tauri : aucun avis ne s'affiche dans ces cas.
export function useLocalNetworkAccess(): LocalNetworkAccess {
  const [access, setAccess] = useState<LocalNetworkAccess>('notRequired')

  useEffect(() => {
    let cancelled = false
    const refresh = () =>
      void tauriLocalNetworkAccess()
        .then((next) => {
          if (!cancelled) setAccess(next)
        })
        .catch(() => {})
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return access
}
```

```tsx
//apps/chat/src/lan/LocalNetworkNotice.tsx
import { typography } from '@attendancy/ui/styles'
import { cn } from '@/lib/utils'
import { describeLocalNetworkNotice, type LocalNetworkNoticeContent } from './local-network-notice'
import { useLocalNetworkAccess } from './useLocalNetworkAccess'

// Un avis d'erreur est une alerte (lue tout de suite) ; une information reste un simple état
const PRESENTATION: Record<LocalNetworkNoticeContent['tone'], { role: 'alert' | 'status'; className: string }> = {
  error: { role: 'alert', className: cn(typography.small, 'text-destructive') },
  info: { role: 'status', className: cn(typography.xsmall, 'text-foreground/60') },
}

export function LocalNetworkNotice() {
  const notice = describeLocalNetworkNotice(useLocalNetworkAccess())
  if (!notice) return null
  const { role, className } = PRESENTATION[notice.tone]
  return (
    <p role={role} className={className}>
      {notice.text}
    </p>
  )
}
```

```diff
--- a/apps/chat/src/lan/LanPage.tsx
+++ b/apps/chat/src/lan/LanPage.tsx
@@ -9,3 +9,4 @@
 import { LanInspector } from './LanInspector'
 import { LanTimeline } from './LanTimeline'
+import { LocalNetworkNotice } from './LocalNetworkNotice'
 import { initialName, readLastAddress, resolveIdentity } from './local-prefs'
@@ -114,3 +115,4 @@
       {!active && (
         <>
+          {canDiscover && <LocalNetworkNotice />}
           {canHost && (
```

```ts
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
```

```diff
--- a/apps/chat/src/lan/MUTATIONS.md
+++ b/apps/chat/src/lan/MUTATIONS.md
@@ -200,1 +200,11 @@
 | E6 | `actions/message.relayed.ts` | Dans `createRelayedMessagesAction`, retirer `if (data.created)` (tout canal est signalé, rejeu compris) | `un seul signal, pour les canaux distincts où un message a été créé`, `que des rejeux ou des refus : aucun signal` | `cd apps/web && bun x vitest run src/services/message/__tests__/message-signal.actions.unit.test.ts` |
+
+---
+
+## 9. `local-network-notice.ts` (iOS — Brique 6 : autorisation réseau local)
+
+| # | Fichier | Mutation (casse volontaire) | Test qui doit échouer | Commande de vérification |
+|---|---|---|---|---|
+| N1 | `local-network-notice.ts` | Dans `describeLocalNetworkNotice`, faire rendre `null` au cas `'unknown'` | `explique où l'autoriser quand l'état est inconnu, sans en faire une erreur` | `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts` |
+| N2 | `local-network-notice.ts` | Dans le cas `'denied'`, remplacer `tone: 'error'` par `tone: 'info'` | `signale le refus comme une erreur, avec le chemin des réglages` | `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts` |
+| N3 | `local-network-notice.ts` | Déplacer `case 'granted':` hors du `return null` (l'accès accordé affiche un avis) | `ne dit rien quand elle est sans objet ou accordée` | `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts` |
```

Pour vérifier chez vous : `cargo test -p attendancy-chat` (module `platform` et `lan`) et `bun x vitest run apps/chat/src/lan/__tests__/local-network-notice.test.ts`.

