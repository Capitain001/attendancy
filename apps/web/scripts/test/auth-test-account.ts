/**
 * Comptes de test déjà confirmés : aucun email n'est envoyé. Base de DEV uniquement.
 *
 * Usage (depuis apps/web) :
 *   bunx tsx --env-file=.env scripts/test/auth-test-account.ts direction
 *   bunx tsx --env-file=.env scripts/test/auth-test-account.ts personal
 *
 * Reproduit l'état juste après le clic sur l'email d'inscription :
 * compte Auth confirmé + ligne User minimale (cf. actions/signup.ts).
 */
import { createClient } from '@supabase/supabase-js'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/generated/prisma/client'

const PASSWORD = 'Test-1234!'

// Mêmes app_metadata que signUpPrincipal / signUpPersonal
const PROFILES = {
  direction: { role: 'DIRECTION', function: 'PRINCIPAL', status: 'NEW' },
  personal: { status: 'NEW' },
} as const

async function main() {
  const kind = process.argv[2] as keyof typeof PROFILES
  if (!PROFILES[kind]) throw new Error('Argument attendu : direction | personal')
  if (process.env.NODE_ENV === 'production') throw new Error('Interdit en production')

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  console.log(`Projet Supabase : ${url}`)

  const supabase = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  })
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  })

  const email = `test-${kind}-${Date.now()}@attendancy.test`
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    app_metadata: PROFILES[kind],
  })
  if (error) throw error

  await prisma.user.create({ data: { id: data.user.id, email, status: 'PENDING' } })
  await prisma.$disconnect()

  console.log(`Connexion sur /login : ${email} / ${PASSWORD}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
