// packages/rpc/src/codec.ts
// Transport RPC : une Date reste une Date et une chaîne reste une chaîne, comme avec les
// Server Actions. Seul format de /api/rpc, dans les deux sens.

const DATE_TAG = "$rpc:date";

export function encode(value: unknown): string | undefined {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, v) {
    // `v` est déjà passé par toJSON : le type d'origine se lit sur le parent.
    return this[key] instanceof Date ? { [DATE_TAG]: v } : v;
  });
}

export function decode(text: string): unknown {
  return JSON.parse(text, (_, v) => {
    if (v === null || typeof v !== "object" || !(DATE_TAG in v)) return v;
    if (Object.keys(v).length !== 1) return v;
    // decode n'accepte que ce qu'encode produit ; null = date invalide, qui le reste.
    const raw: unknown = v[DATE_TAG];
    if (raw !== null && typeof raw !== "string") return v;
    return new Date(raw ?? NaN);
  });
}
