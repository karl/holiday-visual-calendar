import { addDays, format, getDay, isValid, parse } from "date-fns";
import type { MetaFunction } from "@vercel/remix";
import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "@remix-run/react";
import { makePlan, readPlan, type Day, type DayColor } from "../src/calendarJson";
import { CreateCalendar } from "../src/CreateCalendar";
import { CalendarGrid } from "../src/CalendarGrid";
import { useSearchParamForInput } from "../src/useSearchParamForInput";

export const shouldRevalidate = () => {
  return false;
};

export const meta: MetaFunction = ({ location }) => {
  const title =
    new URLSearchParams(location.search).get("title") ?? "Holiday Calendar";

  return [{ title: title }];
};

const defaultStartDate = format(new Date(), "yyyy-MM-dd");

const defaultEvents = `Home, blue, Daddy, https://tjh.com/wp-content/uploads/2023/06/TJH_HERO_TJH-HOME@2x-1-1536x1021.webp
Holiday, orange, https://www.travelsupermarket.com/cdn-cgi/image/f=auto,width=495,height=500,fit=cover,quality=75/sonic/image/source/holiday-type/summer/holidaytype-summer.jpg`;

const parseEvents = (events: string): Array<Day> => {
  return events
    .trim()
    .split("\n")
    .map((event) => {
      const [description, color, imageOrName, image] = event.split(", ");

      return {
        description,
        color: color as DayColor,
        image: image ?? imageOrName,
        name: image ? imageOrName : undefined,
      };
    });
};



export default function Index() {
  const calendarRef = useRef<HTMLDivElement>(null);
  const [savingImage, setSavingImage] = useState(false);
  const [imageStatus, setImageStatus] = useState("");
  const [title, setTitle] = useSearchParamForInput("title", "Holiday Calendar");
  const [start, setStart] = useSearchParamForInput("start", defaultStartDate);
  const [events, setEvents] = useSearchParamForInput("events", defaultEvents);

  let startDate = parse(start, "yyyy-MM-dd", new Date());
  if (!isValid(startDate)) {
    startDate = parse(defaultStartDate, "yyyy-MM-dd", new Date());
  }

  const [params, setParams] = useSearchParams();
  const dated = params.get("eventsV1");
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const stored = useMemo(() => {
    if (dated === null) return null;
    try {
      return readPlan(JSON.stringify({ version: 1, title, start, events: JSON.parse(dated) }));
    } catch (error) {
      return error instanceof Error ? error.message : "Invalid eventsV1.";
    }
  }, [dated, title, start]);
  const parsedDays = stored && typeof stored !== "string" ? stored.days : parseEvents(events);
  function save(plan: ReturnType<typeof makePlan>) {
    const next = new URLSearchParams(params);
    next.set("title", plan.title);
    next.set("start", plan.start);
    next.delete("events");
    next.set("eventsV1", JSON.stringify(plan.events));
    setParams(next, { preventScrollReset: true });
  }
  function saveDays(updated: Day[]) {
    if (dated === null && updated.length > 0) {
      const rows = updated.map(day => [day.description ?? "", day.color ?? "",
        ...(day.name ? [day.name] : []), ...(day.image ? [day.image] : [])].join(", ")).join("\n");
      const decoded = parseEvents(rows);
      if (decoded.length === updated.length && decoded.every((day, index) =>
        (["description", "color", "image", "name"] as const).every(key =>
          (day[key] ?? "") === (updated[index][key] ?? "")))) {
        setEvents(rows);
        return;
      }
    }
    const plan = makePlan(title, startDate, updated);
    try { readPlan(JSON.stringify(plan)); save(plan); setMessage(""); }
    catch (error) { setMessage((error as Error).message); }
  }
  function importDraft() {
    try {
      const plan = readPlan(draft);
      save(makePlan(plan.title, parse(plan.start, "yyyy-MM-dd", new Date()), plan.days));
      setMessage("Calendar imported.");
    } catch (error) { setMessage((error as Error).message); }
  }
  async function copyJson() {
    const text = JSON.stringify(makePlan(title, startDate, parsedDays), null, 2);
    setDraft(text);
    try { await navigator.clipboard.writeText(text); setMessage("Calendar JSON copied."); }
    catch { setMessage("Select and copy the JSON in the text box."); }
  }
  return (
    <div className="min-w-[1200px]">
      <CalendarGrid {...{title,setTitle,startDate,parsedDays,saveDays,calendarRef}} editable structured={dated !== null} />
      <details className="p-4 print:hidden">
        <summary className="p-2 bg-gray-100 border border-gray-500 border-solid rounded cursor-pointer">
          Edit
        </summary>

        {typeof stored !== "string" && <CreateCalendar plan={() => makePlan(title,startDate,parsedDays)} />}
        <EditHolidayCalendar
          startDate={startDate}
          title={title}
          onTitleChange={(newTitle) => setTitle(newTitle)}
          start={start}
          onStartChange={(newStart) => {
            if (dated === null) return setStart(newStart);
            const next = parse(newStart, "yyyy-MM-dd", new Date());
            if (isValid(next)) save(makePlan(title, next, parsedDays));
          }}
          structured={dated !== null}
          events={events}
          onEventsChange={(newEvents) => setEvents(newEvents)}
        />
        {typeof stored === "string" && <p role="alert">Invalid share link. {stored}</p>}
        <details className="p-4">
          <summary className="cursor-pointer font-bold">Calendar JSON</summary>
          <label htmlFor="calendar-json" className="sr-only">Calendar JSON</label>
          <textarea id="calendar-json" rows={6} className="w-full border p-2 font-mono"
            value={draft} onChange={event => { setDraft(event.target.value); setMessage(""); }} />
          <div className="flex gap-4">
            <button className="underline" onClick={copyJson}>Copy JSON</button>
            <button className="underline" onClick={importDraft}>Import JSON</button>
          </div>
          <p role="status">{message}</p>
        </details>
      </details>
      <div className="px-4 print:hidden">
        <button type="button" disabled={savingImage}
          className="rounded border border-gray-500 px-3 py-2 disabled:opacity-50"
          onClick={async () => {
            if (!calendarRef.current || savingImage) return;
            setSavingImage(true);
            setImageStatus("");
            try {
              const { saveCalendarImage } = await import("../src/saveCalendarImage");
              await saveCalendarImage(calendarRef.current, title);
              setImageStatus("PNG downloaded.");
            } catch {
              setImageStatus("Could not save the image. Try a shorter calendar or another browser.");
            } finally {
              setSavingImage(false);
            }
          }}>
          {savingImage ? "Preparing image…" : "Save image"}
        </button>
        <span role="status" className="ml-2">{imageStatus}</span>
      </div>
    </div>
  );
}

type EditHolidayCalendarProps = {
  structured: boolean;
  startDate: Date;
  title: string;
  onTitleChange: (title: string) => void;
  start: string;
  onStartChange: (start: string) => void;
  events: string;
  onEventsChange: (events: string) => void;
};

export const EditHolidayCalendar = ({
  structured,
  startDate,
  title,
  onTitleChange,
  start,
  onStartChange,
  events,
  onEventsChange,
}: EditHolidayCalendarProps) => {
  return (
    <div className="p-4 mt-2 bg-gray-100">
      <div className="mb-4">
        <label
          htmlFor="title"
          className="block mb-2 text-sm font-bold text-gray-700"
        >
          Title
        </label>
        <input
          id="title"
          type="text"
          name="title"
          className="w-full px-3 py-2 leading-tight text-gray-700 border rounded shadow appearance-none focus:outline-none focus:shadow-outline"
          value={title}
          onChange={(event) => {
            onTitleChange(event.target.value);
          }}
        />
      </div>

      <div className="mb-4">
        <label
          htmlFor="startDate"
          className="block mb-2 text-sm font-bold text-gray-700"
        >
          Start Date
        </label>
        <input
          id="startDate"
          type={structured ? "date" : "text"}
          name="startDate"
          className="w-full px-3 py-2 leading-tight text-gray-700 border rounded shadow appearance-none focus:outline-none focus:shadow-outline"
          value={start}
          onChange={(event) => {
            onStartChange(event.target.value);
          }}
        />
      </div>

      {!structured && <div className="mb-4">
        <label
          htmlFor="events"
          className="block mb-2 text-sm font-bold text-gray-700"
        >
          Events
        </label>
        <div className="flex flex-row">
          <div className="w-24 p-2 text-right">
            {[...Array(events.split("\n").length)].map((_, i) => {
              const date = format(addDays(startDate, i), "E do");
              return (
                <div
                  key={i}
                  className="pt-2 pb-1 text-sm text-gray-500 leading"
                >
                  {date}
                </div>
              );
            })}
          </div>
          <textarea
            id="events"
            name="events"
            className="w-full px-3 py-2 leading-loose text-gray-700 border rounded shadow appearance-none text-nowrap focus:outline-none focus:shadow-outline"
            // @ts-expect-error
            style={{ fieldSizing: "content" }}
            value={events}
            onChange={(event) => {
              onEventsChange(event.target.value);
            }}
          />
        </div>
      </div>}
    </div>
  );
};
