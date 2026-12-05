Je commence par l'étape A. Je n'ai rien compilé ni lancé.

`lan.rs` et `Cargo.toml` n'ont rien de réservé au bureau : j'ai relu les deux et il n'y a pas de code à changer côté Rust pour l'étape A. Les écarts sont uniquement dans l'interface.

## 1. Lever le verrou `canHost`

```ts
//apps\chat\src\lan\session.ts
// remplacer le commentaire et la déclaration de canHost (et ajouter isAndroid) :

// Héberger demande le relais natif (application Tauri). Android : au premier plan seulement pour
// l'instant (le service de premier plan vient ensuite). iOS : pas encore construit.
const userAgent = navigator.userAgent
export const isAndroid = /Android/i.test(userAgent)
export const canHost = isTauri() && !/iPhone|iPad|iPod/i.test(userAgent)
```

```ts
//apps\chat\src\lan\session.ts
// dans startHosting, remplacer le message du cas !canHost :
    set({ problem: { code: 'desktop_only', message: "Héberger un salon n'est possible que dans l'application (bureau ou Android)." } })
```

Le code `desktop_only` n'est lu nulle part dans ce que j'ai vu, donc je le laisse tel quel.

## 2. Conseil adapté à la plateforme (`LanPage.tsx`)

```tsx
//apps\chat\src\lan\LanPage.tsx
// import : ajouter isAndroid
import { canDiscover, canHost, isAndroid, lanSession, type LanSessionState } from './session'

// dans Controls, remplacer le paragraphe sur le pare-feu Windows par :
              {isAndroid ? (
                <p className={cn(typography.xsmall, 'text-foreground/60')}>
                  Gardez l&apos;application ouverte au premier plan : l&apos;hébergement peut s&apos;arrêter si elle passe en
                  arrière-plan ou si l&apos;écran s&apos;éteint.
                </p>
              ) : (
                <p className={cn(typography.xsmall, 'text-foreground/60')}>
                  Si personne ne parvient à se connecter, autorisez l&apos;application dans le pare-feu Windows
                  (réseau privé).
                </p>
              )}
```

## 3. Relecture au retour au premier plan (`host.ts`)

C'est déjà dans ton architecture. Quand la WebView est en pause, les événements émis par Rust sont perdus. Au retour, on relit l'instantané par le même chemin que `Lagged`.

```ts
//apps\chat\src\native\host.ts
// dans tauriHostBridge, remplacer onResync :
  onResync: (cb) => {
    const off = subscribe<null>(EVENT_RESYNC, () => cb())
    // Retour au premier plan : les événements émis pendant la pause de la WebView sont perdus
    const onVisible = () => {
      if (document.visibilityState === 'visible') cb()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      off()
      document.removeEventListener('visibilitychange', onVisible)
    }
  },
```

Sur le bureau, cet événement ne part qu'à la réduction/restauration de la fenêtre. Cela relit un instantané qui sera dédoublonné par id (supposé d'après la décision 12, je n'ai pas relu `createLocalHostTransport`).

## 4. Build et essai sur appareil (c'est toi qui exécutes)

Pour éviter le serveur de développement sur le réseau local, je recommande un APK de debug avec l'interface embarquée. Dans PowerShell, avec tes variables :

```
$env:ANDROID_HOME='D:\ANDROID'; $env:NDK_HOME='D:\ANDROID\ndk\27.3.13750724'; $env:JAVA_HOME='C:\Program Files\Java\jdk-21'
cd apps\chat
bun run tauri android build --debug --apk --target aarch64
```

Le chemin de l'APK est affiché en fin de build. Installe-le avec `adb install -r`. Si la compilation Rust échoue, envoie-moi le message : les points les plus probables sont `if-addrs` ou le `target-dir` sur `D:` (supposé, jamais testé sur Android).

**Réglage avant l'essai :** mets la mise en veille de l'écran sur la durée maximale, pour que l'écran éteint ne fausse pas le test au premier plan.

## Ce qu'il faut observer et me rapporter

1. Modèle et version d'Android.
2. Le bloc « Héberger le salon » apparaît-il ? « Ouvrir le salon » réussit-il, et la liste d'adresses est-elle remplie ? Une erreur `NoAddress` signifie que `getifaddrs` ne renvoie rien sur ce téléphone.
3. Un invité (Windows, iPhone ou Android) trouve-t-il le salon par la balise, ou faut-il saisir l'adresse ?
4. Messages dans les deux sens.
5. Mets l'application en arrière-plan 15 secondes puis reviens : le relais tourne-t-il encore (`current()`) ? Les messages reçus pendant ce temps apparaissent-ils au retour ? L'invité Android ou iPhone se reconnecte-t-il tout seul ?
6. Écran éteint 2 minutes, appareil branché, puis non branché : les invités restent-ils connectés ?

## Étape B, dès que tu m'as rapporté ces résultats

Un crate de plugin dédié (Kotlin : service `specialUse`, verrous réveil/Wi-Fi/multicast, notification, demande de `POST_NOTIFICATIONS`, raccourci batterie, demande d'accès réseau local inactive), ajouté aux `members` du workspace, et câblé dans `lan_host_start` / `lan_host_stop`. Les résultats 5 et 6 m'indiqueront si les verrous suffisent ou s'il faut davantage pour tenir écran éteint, et le 2 m'indiquera s'il faut ajouter le repli des adresses par `ConnectivityManager`.