// src/components/tools/perf/PerfProfiler.tsx
// Mesure la durée réelle des rendus d'un sous-arbre (React <Profiler>), pour lib/perf.ts.
// Interrupteur éteint : le Profiler n'est même pas monté. Rappel : React n'appelle pas
// onRender dans un build de production standard (voir lib/perf.ts).
"use client";

import { Profiler, type ProfilerOnRenderCallback, type ReactNode } from "react";
import { perfCount, perfEnabled, perfSample } from "@/lib/perf";

// phase : "mount" | "update" | "nested-update" ; actualDuration : coût du rendu committé (ms).
const onRender: ProfilerOnRenderCallback = (id, phase, actualDuration) => {
  perfSample(`${id}:render-${phase}`, actualDuration);
  perfCount(`${id}:commit`);
};

export function PerfProfiler({ id, children }: { id: string; children: ReactNode }) {
  if (!perfEnabled) return <>{children}</>;
  return (
    <Profiler id={id} onRender={onRender}>
      {children}
    </Profiler>
  );
}
