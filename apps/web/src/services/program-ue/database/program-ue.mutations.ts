// src/services/program-ue/database/program-ue.mutations.ts
import { AppError } from '@/utils/server/error'
import { ERROR_CODES } from '@/config'
import { prisma } from "@/lib/prisma";
import { invalidateCache } from '@/cache/server/graph';;
import { tryConstraint } from "@/utils/server";
import { Prisma } from "@/generated/prisma/client";

export async function addUEToProgram({
  programId,
  ueId,
  semester,
  order,
  isOptional = false,
}: {
  programId: string;
  ueId: string;
  semester?: number;
  order?: number;
  isOptional?: boolean;
}) {
  const result = await tryConstraint(
    prisma.programUE.create({
      data: {
        programId,
        ueId,
        semester,
        order,
        isOptional,
      },
    })
  );

  await invalidateCache("PROGRAM", programId);
  return result;
}

export async function removeUEFromProgram({
  programUEId,
  programId,
  ueId,
}: {
  programUEId?: string;
  programId: string;
  ueId?: string;
}) {
  const where: Prisma.ProgramUEWhereInput = { programId };

  if (programUEId) {
    where.id = programUEId;
  } else if (ueId) {
    where.ueId = ueId;
  } else {
    throw new AppError({ message: "programUEId ou ueId requis", code: ERROR_CODES.BAD_REQUEST });
  }

  const result = await prisma.programUE.deleteMany({ where });

  await invalidateCache("PROGRAM", programId);
  await invalidateCache("PROGRAM", programId);

  if (ueId) {
    await invalidateCache("UE", ueId);
  }

  return result;
}

export async function updateProgramUE({
  programId,
  ueId,
  data,
}: {
  programId: string;
  ueId: string;
  data: {
    semester?: number;
    order?: number;
    isOptional?: boolean;
    isCompleted?: boolean;
  };
}) {
  const result = await prisma.programUE.updateMany({
    where: {
      programId,
      ueId,
    },
    data,
  });

  await invalidateCache("PROGRAM", programId);
  return result;
}
