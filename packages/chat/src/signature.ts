import type { Envelope } from './types'

// Signature d'une enveloppe : l'auteur signe, le serveur central vérifie (étape 3).
// Le moteur ne connaît ni l'algorithme ni la clé : le signeur est injecté.
// Valeur retournée : la signature encodée en chaîne (champ `sig` de l'enveloppe).
export type Signer = (payload: Uint8Array) => Promise<string>

// Champs couverts par la signature. `authorName` (affichage, modifiable) et `sig` sont exclus.
export type SignedFields = Pick<
  Envelope,
  'v' | 'id' | 'channelId' | 'authorId' | 'content' | 'parentId' | 'createdAt'
>

// Étiquette de domaine : une signature faite pour un autre usage ne peut pas être rejouée ici.
// Tout changement de format incrémente la version dans l'étiquette.
const DOMAIN = 'attendancy-msg-v1'

// Format canonique : tableau JSON à ordre FIXE (jamais un objet, dont l'ordre des clés n'est
// pas un contrat), chaînes échappées par JSON.stringify, encodage UTF-8. Le serveur doit
// reconstruire exactement les mêmes octets à partir de l'enveloppe reçue.
export function signingPayload(f: SignedFields): Uint8Array {
  const canonical = JSON.stringify([
    DOMAIN,
    f.v,
    f.id,
    f.channelId,
    f.authorId,
    f.content,
    f.parentId ?? null,
    f.createdAt,
  ])
  return new TextEncoder().encode(canonical)
}

export function signEnvelope(sign: Signer, f: SignedFields): Promise<string> {
  return sign(signingPayload(f))
}
