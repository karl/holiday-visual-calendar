import { addDays, differenceInCalendarDays, format, isValid, parse } from "date-fns";

export const palette = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"] as const;
export type DayColor = typeof palette[number];
export type Day = {
  type?: "blank" | "addPlaceholder";
  description?: string;
  color?: DayColor;
  name?: string;
  image?: string;
};

const pattern = "yyyy-MM-dd";
function calendarDate(value: unknown, field: string) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = parse(value, pattern, new Date());
    if (isValid(date) && format(date, pattern) === value) return date;
  }
  throw new Error(`${field} must be a real date in YYYY-MM-DD format.`);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readPlan(text: string) {
  let plan: unknown;
  try { plan = JSON.parse(text); }
  catch { throw new Error("Invalid JSON. Check quotation marks, commas and brackets."); }
  if (!record(plan) || plan.version !== 1) throw new Error("Set version to the number 1.");
  if (typeof plan.title !== "string") throw new Error("title must be a string.");
  const startDate = calendarDate(plan.start, "start");
  if (!Array.isArray(plan.events)) throw new Error("events must be an array.");
  const days: Day[] = [];
  for (const [index, entry] of plan.events.entries()) {
    const field = `events[${index}]`;
    if (!record(entry)) throw new Error(`${field} must be an object.`);
    const offset = differenceInCalendarDays(calendarDate(entry.date, field + ".date"), startDate);
    if (offset < 0 || offset >= 3660) throw new Error(`${field}.date must fall within 3660 days beginning at start.`);
    if (days[offset]) throw new Error(`${field}.date duplicates ${entry.date}.`);
    if (typeof entry.description !== "string") throw new Error(`${field}.description must be a string.`);
    if (!palette.includes(entry.colour as DayColor)) throw new Error(`${field}.colour must be one of ${palette.join(", ")}.`);
    const day: Day = { description: entry.description, color: entry.colour as DayColor };
    for (const key of ["name", "image"] as const) {
      if (!(key in entry)) continue;
      if (typeof entry[key] !== "string") throw new Error(`${field}.${key} must be a string or omitted.`);
      day[key] = entry[key];
    }
    days[offset] = day;
  }
  return { title: plan.title, start: format(startDate, pattern), days: Array.from(days, day => day ?? { type: "blank" } as Day) };
}

export function makePlan(title: string, start: Date, days: Day[]) {
  return {
    version: 1, title, start: format(start, pattern),
    events: days.flatMap((day, index) => day.type ? [] : [{
      date: format(addDays(start, index), pattern),
      description: day.description ?? "",
      colour: palette.includes(day.color as DayColor) ? day.color : "blue",
      name: day.name, image: day.image,
    }]),
  };
}
