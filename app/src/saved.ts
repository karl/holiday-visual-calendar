import { parseISO } from "date-fns";
import { makePlan, readPlan } from "./calendarJson";

export type Plan = ReturnType<typeof makePlan>;
export function parsePlan(text: string): Plan {
  const parsed = readPlan(text);
  return makePlan(parsed.title, parseISO(parsed.start), parsed.days);
}
export type Access = "view" | "edit";
export type CalendarState = { plan: Plan; revision: string; access: Access; viewKey?: string };
export const photoId = (image?: string) => image?.match(/^photo:([a-f0-9]{32})$/)?.[1];
export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};
