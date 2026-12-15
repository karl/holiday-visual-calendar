import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import type { Plan } from "./saved";

type Event = Plan["events"][number];
export type Difference = { field: string; mine: string; latest: string };

function show(value: unknown): string {
  if (value === undefined) return "(empty)";
  if (typeof value === "string") return value.startsWith("photo:") ? "Uploaded photo" : value || "(blank)";
  if (value && typeof value === "object" && "description" in value) return String(value.description || "Untitled day");
  return JSON.stringify(value);
}

// Start from the latest snapshot. Apply only changes made since the editor's base.
export function mergePlan(base: Plan, mine: Plan, latest: Plan, choices: Record<string, boolean> = {}) {
  const conflicts: Difference[] = [];
  function pick<T>(field: string, original: T, local: T, remote: T): T {
    const a = JSON.stringify(original), b = JSON.stringify(local), c = JSON.stringify(remote);
    if (b === a || b === c) return remote;
    if (c === a) return local;
    if (choices[field] === undefined) conflicts.push({ field, mine: show(local), latest: show(remote) });
    return choices[field] === false ? remote : local;
  }
  const title = pick("Title", base.title, mine.title, latest.title);
  // A start-date edit moves the grid. Compare the same grid positions in all three versions.
  const start = pick("Start date", base.start, mine.start, latest.start);
  const byDate = (plan: Plan) => {
    const offset = differenceInCalendarDays(parseISO(start), parseISO(plan.start));
    return new Map(plan.events.map(day => {
      const date = offset ? format(addDays(parseISO(day.date), offset), "yyyy-MM-dd") : day.date;
      return [date, { ...day, date }] as const;
    }));
  };
  const before = byDate(base), local = byDate(mine), remote = byDate(latest);
  const dates = new Set([...before.keys(), ...local.keys(), ...remote.keys()]);
  const events: Event[] = [];
  for (const date of [...dates].sort()) {
    const original = before.get(date), left = local.get(date), right = remote.get(date);
    if (!left || !right) {
      const day = pick(date + " · day", original, left, right);
      if (day) events.push(day);
      continue;
    }
    const day = { ...right };
    for (const field of ["description", "colour", "name", "image"] as const) {
      const value = pick(date + " · " + field, original?.[field], left[field], right[field]);
      Object.assign(day, { [field]: value });
    }
    events.push(day);
  }
  return { plan: { ...latest, title, start, events }, conflicts };
}
