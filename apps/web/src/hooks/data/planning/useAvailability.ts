// src/hooks/data/planning/useAvailability.ts
//
// Hook React Query pour vérifier la disponibilité des ressources en temps réel.
// ─────────────────────────────────────────────────────────────────────────────
// - Debounce 300ms sur les inputs pour éviter les appels en rafale
// - Désactivé automatiquement si start/end invalides
// - Résultat par ressource : { id, available }

"use client";

import { useQuery }               from "@tanstack/react-query";
import { useDebounce }            from "@/hooks/utils/use-debounce";
import { checkAvailabilityAction } from "@/services/planning/conflict/actions";
import type { CheckAvailabilityActionParams } from "@attendancy/types";
import { perfCount, perfEnabled, perfSample, perfStart } from "@/lib/perf";

// ─── Types ────────────────────────────────────────────────────────────────────

// Ressources effectivement CHOISIES dans le formulaire (une par type, toutes optionnelles).
export interface SelectedResources {
    roomId?:    string;
    teacherId?: string;
    classId?:   string;
    groupId?:   string;
}

export interface UseAvailabilityParams {
    start?:             Date | null;
    end?:               Date | null;
    rooms?:             { id: string }[];
    teachers?:          { id: string }[];
    classes?:           { id: string }[];
    groups?:            { id: string }[];
    selected?:          SelectedResources;
    excludeScheduleId?: string;
    enabled?:           boolean;
}

export interface ResourceAvailability {
    id:        string;
    available: boolean;
}

export interface AvailabilityResult {
    rooms:    ResourceAvailability[];
    teachers: ResourceAvailability[];
    classes:  ResourceAvailability[];
    groups:   ResourceAvailability[];
}

// ─── Clé de cache React Query ─────────────────────────────────────────────────

export const availabilityKeys = {
    all:    ["availability"] as const,
    check:  (params: CheckAvailabilityActionParams) =>
                ["availability", "check", params] as const,
};

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAvailability(params: UseAvailabilityParams) {
    // Un appel = un rendu du composant hôte : la cadence révèle un rendu qui tourne en boucle.
    perfCount("availability:render");

    const {
        start,
        end,
        rooms        = [],
        teachers     = [],
        classes      = [],
        groups       = [],
        excludeScheduleId,
        selected,
        enabled: enabledOverride,
    } = params;

    const debouncedParams = useDebounce(
        { start, end, rooms, teachers, classes, groups, excludeScheduleId },
        300
    );

    const isInvalidDate =
        !!debouncedParams.start &&
        !!debouncedParams.end &&
        debouncedParams.start >= debouncedParams.end;

    const hasResources =
        debouncedParams.rooms.length    > 0 ||
        debouncedParams.teachers.length > 0 ||
        debouncedParams.classes.length  > 0 ||
        debouncedParams.groups.length   > 0;

    const isEnabled = enabledOverride ?? (!isInvalidDate && hasResources);

    const query = useQuery({
        queryKey: availabilityKeys.check({
            start:             debouncedParams.start!,
            end:               debouncedParams.end!,
            rooms:             debouncedParams.rooms,
            teachers:          debouncedParams.teachers,
            classes:           debouncedParams.classes,
            groups:            debouncedParams.groups,
            excludeScheduleId: debouncedParams.excludeScheduleId,
        }),

        queryFn: async () => {
            // Aller-retour réseau + action serveur ; le détail donne la taille de la requête.
            const stop = perfStart(
                "availability:fetch",
                `rooms=${debouncedParams.rooms.length} teachers=${debouncedParams.teachers.length} ` +
                `classes=${debouncedParams.classes.length} groups=${debouncedParams.groups.length}`,
            );
            try {
                const res = await checkAvailabilityAction({
                    start:             debouncedParams.start!,
                    end:               debouncedParams.end!,
                    rooms:             debouncedParams.rooms,
                    teachers:          debouncedParams.teachers,
                    classes:           debouncedParams.classes,
                    groups:            debouncedParams.groups,
                    excludeScheduleId: debouncedParams.excludeScheduleId,
                });

                if ('error' in res) throw new Error(res.error);
                return res.data as AvailabilityResult;
            } finally {
                stop();
            }
        },

        enabled:   isEnabled,
        staleTime: 30_000,
        retry:     false,
    });

    // Coût de construction des 4 Map (ici, à chaque rendu).
    const mapsStart = perfEnabled ? performance.now() : 0;
    const availabilityMap = {
        rooms:    new Map(query.data?.rooms.map(    (r) => [r.id, r.available]) ?? []),
        teachers: new Map(query.data?.teachers.map( (t) => [t.id, t.available]) ?? []),
        classes:  new Map(query.data?.classes.map(  (c) => [c.id, c.available]) ?? []),
        groups:   new Map(query.data?.groups.map(   (g) => [g.id, g.available]) ?? []),
    };
    if (perfEnabled) perfSample("availability:build-maps", performance.now() - mapsStart);

    // Occupée = false. Absente des résultats (id inconnu, pas encore vérifiée) = ignorée.
    const isBusy = (map: Map<string, boolean>, id?: string) => !!id && map.get(id) === false;

    // Avec `selected` : conflit seulement si une ressource CHOISIE est occupée. Les autres
    // salles / profs de la liste ne servent qu'aux libellés « (occupée) » des sélecteurs.
    // Sans `selected` : comportement historique (n'importe quelle ressource de la liste).
    const hasConflict = !query.data
        ? false
        : selected
          ? isBusy(availabilityMap.rooms, selected.roomId) ||
            isBusy(availabilityMap.teachers, selected.teacherId) ||
            isBusy(availabilityMap.classes, selected.classId) ||
            isBusy(availabilityMap.groups, selected.groupId)
          : [...availabilityMap.rooms.values(),
             ...availabilityMap.teachers.values(),
             ...availabilityMap.classes.values(),
             ...availabilityMap.groups.values()].some((v) => !v);

    return {
        isInvalidDate,
        data:      query.data,
        isLoading: query.isLoading && isEnabled,
        isError:   query.isError,
        error:     query.error,
        isRoomAvailable:    (id: string) => availabilityMap.rooms.get(id)    ?? true,
        isTeacherAvailable: (id: string) => availabilityMap.teachers.get(id) ?? true,
        isClassAvailable:   (id: string) => availabilityMap.classes.get(id)  ?? true,
        isGroupAvailable:   (id: string) => availabilityMap.groups.get(id)   ?? true,
        hasConflict,
        isChecking: isEnabled && (query.isFetching || query.isLoading),
    };
}
