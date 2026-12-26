// src/hooks/data/planning/useAvailability.ts
//
// Hook React Query pour vérifier la disponibilité des ressources en temps réel.
// ─────────────────────────────────────────────────────────────────────────────
// - Debounce 300ms sur les inputs pour éviter les appels en rafale
// - Désactivé automatiquement si start/end invalides
// - Résultat par ressource : { id, available }

"use client";

import { useMemo }                from "react";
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

// ─── Aides ────────────────────────────────────────────────────────────────────

// Liste vide à référence stable : un défaut `[]` serait un tableau neuf à chaque rendu.
const NO_IDS: { id: string }[] = [];

const idsKey = (list: { id: string }[]) => list.map((item) => item.id).join(",");

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAvailability(params: UseAvailabilityParams) {
    // Un appel = un rendu du composant hôte : la cadence révèle un rendu qui tourne en boucle.
    perfCount("availability:render");

    const {
        start,
        end,
        rooms        = NO_IDS,
        teachers     = NO_IDS,
        classes      = NO_IDS,
        groups       = NO_IDS,
        excludeScheduleId,
        selected,
        enabled: enabledOverride,
    } = params;

    // Entrée du debounce : sa référence ne change que si son CONTENU change. Recréée à chaque
    // rendu, elle relançait useDebounce (dépendance [value]) à chaque rendu : après un premier
    // rendu venu d'ailleurs, le formulaire se re-rendait en boucle, toutes les ~300 ms, tant
    // qu'il était ouvert.
    const inputKey = [
        start?.getTime(), end?.getTime(),
        idsKey(rooms), idsKey(teachers), idsKey(classes), idsKey(groups),
        excludeScheduleId,
    ].join("|");
    const debounceInput = useMemo(
        () => ({ start, end, rooms, teachers, classes, groups, excludeScheduleId }),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- clé de contenu volontaire (voir ci-dessus)
        [inputKey],
    );
    const debouncedParams = useDebounce(debounceInput, 300);

    const isInvalidDate =
        !!debouncedParams.start &&
        !!debouncedParams.end &&
        debouncedParams.start >= debouncedParams.end;

    const hasResources =
        debouncedParams.rooms.length    > 0 ||
        debouncedParams.teachers.length > 0 ||
        debouncedParams.classes.length  > 0 ||
        debouncedParams.groups.length   > 0;

    const hasSlot = !!debouncedParams.start && !!debouncedParams.end && !isInvalidDate;

    // `enabled` ne fait que restreindre : il ne contourne jamais les gardes de créneau et de ressources.
    const isEnabled = (enabledOverride ?? true) && hasSlot && hasResources;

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

    // Reconstruites seulement quand le résultat change, et non à chaque rendu du composant hôte.
    const availabilityMap = useMemo(() => {
        const mapsStart = perfEnabled ? performance.now() : 0;
        const maps = {
            rooms:    new Map(query.data?.rooms.map(    (r) => [r.id, r.available]) ?? []),
            teachers: new Map(query.data?.teachers.map( (t) => [t.id, t.available]) ?? []),
            classes:  new Map(query.data?.classes.map(  (c) => [c.id, c.available]) ?? []),
            groups:   new Map(query.data?.groups.map(   (g) => [g.id, g.available]) ?? []),
        };
        if (perfEnabled) perfSample("availability:build-maps", performance.now() - mapsStart);
        return maps;
    }, [query.data]);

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
