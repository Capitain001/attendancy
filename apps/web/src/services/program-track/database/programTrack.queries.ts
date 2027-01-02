// src/services/program-track/database/programTrack.queries.ts
import { prisma } from "@/lib/prisma";
import { ProgramTrack } from "@/generated/prisma/client";
import { cacheLife, cacheTag } from "next/cache";

import { CACHE } from '@/cache/server/key';;;

export type AddProgramTrackData = Pick<ProgramTrack, "name" | "departmentId">;
export type UpdateProgramTrackData = Partial<AddProgramTrackData>;

export async function getProgramTracks({ orgId, departmentId }: { orgId: string; departmentId?: string }) {
  "use cache";
  cacheTag(CACHE.PROGRAM_TRACK(orgId));
  cacheLife(CACHE.PROGRAM_TRACK.life);

  return prisma.programTrack.findMany({
    where: { orgId, ...(departmentId ? { departmentId } : {}) },
    select: {
      id: true,
      name: true,
      department: { select: { id: true, name: true } },
      description: true,
      _count: { select: { classes: true } },
    },
    orderBy: [{ name: "asc" }],
  });
}

export async function getProgramTracksBasic({ orgId, departmentId }: { orgId: string; departmentId?: string }) {
  "use cache";
  cacheTag(CACHE.PROGRAM_TRACK(orgId));
  cacheLife(CACHE.PROGRAM_TRACK.life);

  return prisma.programTrack.findMany({
    where: { orgId, ...(departmentId ? { departmentId } : {}) },
    select: { id: true, name: true, departmentId: true, description: true },
    orderBy: [{ name: "asc" }],
  });
}

export async function getProgramTrack({ programTrackId, orgId }: { programTrackId: string; orgId: string }) {
  "use cache";
  cacheTag(CACHE.PROGRAM_TRACK(orgId));
  cacheLife(CACHE.PROGRAM_TRACK.life);

  return prisma.programTrack.findFirst({
    where: { id: programTrackId, orgId },
    select: {
      id: true,
      name: true,
      description: true,
      department: { select: { id: true, name: true } },
      _count: { select: { classes: true } },
    },
  });
}
