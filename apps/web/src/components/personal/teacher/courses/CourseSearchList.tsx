// src/components/personal/teacher/courses/CourseSearchList.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { Clock, Search } from "lucide-react";
import { input } from "@attendancy/ui/styles";

import { personal } from "@/modules/personal/paths";
import type { GetPersonalCoursesDto } from "@/features/personal/services/course";

type Course = GetPersonalCoursesDto[number];

// Recherche insensible à la casse et aux accents.
const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

function groupByClass(courses: Course[]) {
  const groups = new Map<string, { classId: string; name: string; courses: Course[] }>();

  for (const course of courses) {
    const group = groups.get(course.classId);
    if (group) group.courses.push(course);
    else groups.set(course.classId, { classId: course.classId, name: course.class.name, courses: [course] });
  }

  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export function CourseSearchList({ courses, slug }: { courses: Course[]; slug: string }) {
  const [query, setQuery] = useState("");

  const search = normalize(query);
  const filtered = courses.filter((course) =>
    normalize(`${course.name} ${course.class.name}`).includes(search),
  );
  const groups = groupByClass(filtered);

  return (
    <div className="space-y-6">
      <div className="relative">
        <Search aria-hidden="true" className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher un cours ou une classe…"
          aria-label="Rechercher un cours ou une classe"
          className={`${input.base} w-full pl-9`}
        />
      </div>

      {groups.length === 0 ? (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">
          Aucun résultat pour « {query} ».
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.classId} className="group/class space-y-2">
            <h2 className="flex items-baseline justify-between text-sm font-semibold text-foreground">
              {group.name}
              <span className="font-mono text-xs font-normal tabular-nums text-foreground/50">
                {group.courses.length}
              </span>
            </h2>

            <ul className="divide-y divide-foreground/15 border-y border-foreground/15 group-last/class:border-b-0">
              {group.courses.map((course, index) => (
                <li key={course.id}>
                  <Link
                    href={`${personal.classes(slug)}/${group.classId}/courses/${course.id}`}
                    className="group/row flex min-h-12 items-center gap-3 px-1 py-3 text-sm transition-colors hover:bg-foreground/[0.03] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-foreground sm:px-2"
                  >
                    <span className="w-6 shrink-0 font-mono text-xs tabular-nums text-foreground/45">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground/90 group-hover/row:text-foreground">
                      {course.name}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs tabular-nums text-foreground/50">
                      <Clock aria-hidden="true" className="size-3.5" />
                      {course.durationDone ?? 0}/{course.durationTotal ?? 0}h
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}