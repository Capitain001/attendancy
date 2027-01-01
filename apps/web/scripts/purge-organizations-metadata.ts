/**
 * Purge la clé `organizations` restée dans les métadonnées Supabase : tant qu'elle
 * existe, les JWT restent lourds. À lancer APRÈS le déploiement du code qui ne l'écrit plus.
 *
 * Simulation par défaut : rien n'est écrit sans `--apply`.
 *
 * Usage (depuis apps/web) :
 *   bunx tsx --env-file=.env scripts/purge-organizations-metadata.ts
 *   bunx tsx --env-file=.env scripts/purge-organizations-metadata.ts --user=<id> --apply   # un compte d'abord
 *   bunx tsx --env-file=.env scripts/purge-organizations-metadata.ts --apply
 *
 * Un compte dont une entrée du tableau n'a pas de ligne `UserOrganization` est signalé et sauté.
 */
import { createClient, type User } from '@supabase/supabase-js'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/generated/prisma/client'

const KEY = 'organizations'
const PAGE_SIZE = 200

async function main() {
  const apply = process.argv.includes('--apply')
  const userId = process.argv.find((arg) => arg.startsWith('--user='))?.slice('--user='.length)

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  console.log(`Projet Supabase : ${url}`)
  console.log(apply ? 'Mode : écriture' : 'Mode : simulation (aucune écriture)')

  const supabase = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  })
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  })

  const readUser = async (id: string) => {
    const { data, error } = await supabase.auth.admin.getUserById(id)
    if (error) throw error
    return data.user
  }

  async function* targets(): AsyncGenerator<User> {
    if (userId) {
      yield await readUser(userId)
      return
    }
    // La purge ne supprime aucun compte : la pagination reste stable pendant le parcours
    for (let page = 1; ; page++) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PAGE_SIZE })
      if (error) throw error
      if (data.users.length === 0) return
      yield* data.users
    }
  }

  const total = { concerned: 0, purged: 0, skipped: 0 }

  try {
    for await (const user of targets()) {
      const inApp = Boolean(user.app_metadata?.[KEY])
      // Anciens comptes : la clé a pu être copiée dans user_metadata à l'invitation
      const inProfile = Boolean(user.user_metadata?.[KEY])
      if (!inApp && !inProfile) continue
      total.concerned++

      // Seul le tableau d'app_metadata représentait des adhésions
      const entries: { id?: string }[] = user.app_metadata?.[KEY] ?? []
      const memberships = await prisma.userOrganization.findMany({
        where: { userId: user.id },
        select: { orgId: true },
      })
      const known = new Set(memberships.map(({ orgId }) => orgId))
      const missing = entries.filter(({ id }) => !id || !known.has(id))

      if (missing.length > 0) {
        total.skipped++
        console.warn(`SAUTÉ ${user.id} : sans adhésion en base : ${missing.map(({ id }) => id ?? '?').join(', ')}`)
        continue
      }

      if (!apply) {
        console.log(`À purger ${user.id}`)
        continue
      }

      // Relu juste avant d'écrire, et renvoyé en entier : correct que l'API fusionne ou remplace
      const fresh = await readUser(user.id)
      const { data, error } = await supabase.auth.admin.updateUserById(user.id, {
        ...(inApp && { app_metadata: { ...fresh.app_metadata, [KEY]: null } }),
        ...(inProfile && { user_metadata: { ...fresh.user_metadata, [KEY]: null } }),
      })
      if (error) throw error

      // Arrêt immédiat si l'écriture n'a pas l'effet attendu
      const app = data.user.app_metadata
      const profile = data.user.user_metadata
      if (app?.[KEY] || profile?.[KEY] || app?.organization?.id !== fresh.app_metadata?.organization?.id) {
        throw new Error(`Résultat inattendu pour ${user.id} : purge interrompue`)
      }

      total.purged++
      console.log(`Purgé ${user.id}`)
    }
  } finally {
    await prisma.$disconnect()
    console.log(`Concernés : ${total.concerned} | purgés : ${total.purged} | sautés : ${total.skipped}`)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
