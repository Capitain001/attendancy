// src/modules/invitation/direction/database.ts
// src/services/invitation/direction/database.ts
import { prisma } from "@/lib/prisma";
import type { Function as PrismaFunction } from "@/generated/prisma/client";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE } from "@/cache/server/key";

/**
 * Vérifie que les fonctions existent dans l'organisation
 * 
 * @param functionNames - Noms des fonctions à valider
 * @param orgId - ID de l'organisation
 * @returns Liste des fonctions valides et invalides
 */
export async function checkFunctionsExist(
  functionNames: string[],
  orgId: string
): Promise<{ valid: string[]; invalid: string[] }> {
  "use cache";
  cacheTag(CACHE.FUNCTION(orgId));
  cacheLife(CACHE.FUNCTION.life);

  if (functionNames.length === 0) {
    return { valid: [], invalid: [] };
  }

  const functions = await prisma.function.findMany({
    where: {
      orgId,
      name: {
        in: functionNames,
      },
    },
    select: {
      name: true,
    },
  });

  const validNames = new Set(functions.map((f) => f.name));
  const valid: string[] = [];
  const invalid: string[] = [];

  functionNames.forEach((name) => {
    if (validNames.has(name)) {
      valid.push(name);
    } else {
      invalid.push(name);
    }
  });

  return { valid, invalid };
}

/**
 * Récupère les fonctions d'une organisation par leurs noms
 * 
 * @param functionNames - Noms des fonctions à récupérer
 * @param orgId - ID de l'organisation
 * @returns Liste des fonctions trouvées
 */
export async function getFunctionsByNames(
  functionNames: string[],
  orgId: string
): Promise<PrismaFunction[]> {
  "use cache";
  cacheTag(CACHE.FUNCTION(orgId));
  cacheLife(CACHE.FUNCTION.life);

  if (functionNames.length === 0) {
    return [];
  }

  return prisma.function.findMany({
    where: {
      orgId,
      name: {
        in: functionNames,
      },
    },
  });
}

/**
 * Vérifie si toutes les fonctions existent dans l'organisation
 * 
 * @param functionNames - Noms des fonctions à vérifier
 * @param orgId - ID de l'organisation
 * @returns true si toutes les fonctions existent, false sinon
 */
export async function allFunctionsExist(
  functionNames: string[],
  orgId: string
): Promise<boolean> {
  "use cache";
  cacheTag(CACHE.FUNCTION(orgId));
  cacheLife(CACHE.FUNCTION.life);

  if (functionNames.length === 0) {
    return false;
  }

  const count = await prisma.function.count({
    where: {
      orgId,
      name: {
        in: functionNames,
      },
    },
  });

  return count === functionNames.length;
}

