// src/lib/prisma.ts
// src/lib/db.ts
// Singleton Prisma — adapter pg (driver natif, requis par Prisma v7).
// Le client est généré dans src/generated/prisma/ (gitignored) :
// ce fichier ne compile qu'après `npx prisma generate` (voir prisma/schemas/README.md).
//
// Le singleton global évite d'épuiser le pool de connexions en dev (HMR
// recharge les modules mais pas globalThis).
import { PrismaClient } from '@/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { logTiming, timingEnabled } from '@/lib/timing'

function createPrismaClient() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! })
  const client = new PrismaClient({
    adapter,
    // Les requêtes passent en événement (et non plus en stdout) pour récupérer leur durée.
    log: [
      { emit: 'event', level: 'query' },
      { emit: 'stdout', level: 'warn' },
      { emit: 'stdout', level: 'error' },
    ],
  })

  // Diagnostic de latence (LOG_TIMINGS=1) : durée SQL de chaque requête, en millisecondes.
  // Le libellé garde l'opération et la table ; la durée est celle de la requête côté driver,
  // sans l'attente d'une connexion du pool ni le reste de l'action.
  if (timingEnabled) {
    client.$on('query', (event) => {
      const operation = event.query.split(' ', 1)[0]
      const table = /(?:FROM|INTO|UPDATE)\s+"[^"]+"\."([^"]+)"/i.exec(event.query)?.[1] ?? '?'
      logTiming(`sql ${operation} ${table}`, event.duration)
    })
  }

  return client
}

// ReturnType : le client porte le type de sa configuration de log (événement `query`)
const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createPrismaClient> }

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}