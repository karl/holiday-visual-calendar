import { addDays, format, getDay, isValid, parse } from "date-fns";
import type { MetaFunction } from "@vercel/remix";
import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "@remix-run/react";
import { makePlan, readPlan, type Day, type DayColor } from "../src/calendarJson";
import { EditableText } from "../src/EditableText";
import { useSearchParamForInput } from "../src/useSearchParamForInput";

export const shouldRevalidate = () => {
  return false;
};

export const meta: MetaFunction = ({ location }) => {
  const title =
    new URLSearchParams(location.search).get("title") ?? "Holiday Calendar";

  return [{ title: title }];
};

type ColorInfo = {
  background: string;
  labelBackground: string;
  border: string;
};

const colors: Record<DayColor, ColorInfo> = {
  red: {
    background: "bg-red-100",
    labelBackground: "bg-red-600",
    border: "border-red-600",
  },
  orange: {
    background: "bg-orange-100",
    labelBackground: "bg-orange-500",
    border: "border-orange-500",
  },
  yellow: {
    background: "bg-yellow-100",
    labelBackground: "bg-yellow-500",
    border: "border-yellow-500",
  },
  green: {
    background: "bg-green-100",
    labelBackground: "bg-green-600",
    border: "border-green-600",
  },
  teal: {
    background: "bg-teal-100",
    labelBackground: "bg-teal-600",
    border: "border-teal-600",
  },
  blue: {
    background: "bg-blue-100",
    labelBackground: "bg-blue-500",
    border: "border-blue-500",
  },
  purple: {
    background: "bg-purple-100",
    labelBackground: "bg-purple-500",
    border: "border-purple-500",
  },
  pink: {
    background: "bg-pink-100",
    labelBackground: "bg-pink-500",
    border: "border-pink-500",
  },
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

const placeholderDay: Day = { type: "addPlaceholder" };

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
  const days = useMemo(() => [...parsedDays, placeholderDay], [parsedDays]);

  // Add padding days to the beginning and end of the month
  let dayOfWeekStart = getDay(startDate);
  if (dayOfWeekStart === 0) {
    dayOfWeekStart = 7;
  }
  const numPaddingDaysBeginning = dayOfWeekStart - 1;
  let dayOfWeekEnd = getDay(addDays(startDate, days.length - 1));
  if (dayOfWeekEnd === 0) {
    dayOfWeekEnd = 7;
  }
  const numPaddingDaysEnding = 7 - dayOfWeekEnd;

  const paddedDays = [...days];
  paddedDays.unshift(
    ...[...Array(numPaddingDaysBeginning)].map((): Day => ({ type: "blank" }))
  );
  paddedDays.push(
    ...[...Array(numPaddingDaysEnding)].map((): Day => ({ type: "blank" }))
  );

  // split days into weeks
  const weeks = [];
  for (let i = 0; i < paddedDays.length; i += 7) {
    weeks.push(paddedDays.slice(i, i + 7));
  }

  return (
    <div className="min-w-[1200px]">
      <div ref={calendarRef} className="flow-root">
      <h1 className="m-6 text-5xl font-bold text-center text-gray-800 print:hidden">
        <EditableText value={title} onChange={setTitle} placeholder="Title" />
      </h1>
      <div
        className="flex flex-col gap-2 p-4"
        style={{ WebkitPrintColorAdjust: "exact" }}
      >
        {weeks.map((week, weekIndex) => (
          <div
            data-export-empty={week.some(day => day.type === "addPlaceholder") && week.every(day => day.type) || undefined}
            key={weekIndex}
            className="flex justify-center gap-2 break-inside-avoid-page"
          >
            {week.map((day, dayIndex) => {
              if (day.type === "blank") {
                return <div key={dayIndex} className="size-40" />;
              }

              if (day.type === "addPlaceholder") {
                return (
                  <button
                    data-export-placeholder
                    key={dayIndex}
                    className="size-40 rounded-md hover:bg-gray-100 text-gray-300 hover:text-black print:invisible p-1 text-center"
                    onClick={() => {
                      saveDays([...parsedDays, { description: "", color: "blue" }]);
                    }}
                  >
                    +
                  </button>
                );
              }

              const index = weekIndex * 7 + dayIndex - numPaddingDaysBeginning;
              const update = (change: Partial<Day>) =>
                saveDays(parsedDays.map((item, i) => i === index ? { ...item, ...change } : item));
              const deleteDay = () => saveDays(dated === null
                ? parsedDays.filter((_, i) => i !== index)
                : parsedDays.map((item, i) => i === index ? { type: "blank" } : item));

              const date = format(
                addDays(
                  startDate,
                  weekIndex * 7 + dayIndex - numPaddingDaysBeginning
                ),
                "E do"
              );
              const color = day.color || "blue";
              const colorInfo = colors[color] ?? colors.blue;

              return (
                <div
                  key={dayIndex}
                  className={`group size-40 rounded-md ${colorInfo.background} border-solid border-4 ${colorInfo.border} p-1 flex flex-col justify-between bg-cover bg-center relative`}
                  style={{
                    backgroundImage: `url(${day.image})`,
                  }}
                >
                  <div>
                    <p
                      className={
                        "float-left px-1 text-sm text-white bg-black rounded-sm bg-opacity-15" +
                        (day.name ? "" : " bg-transparent text-transparent")
                      }
                      style={
                        day.name
                          ? { textShadow: "rgba(0, 0, 0, 0.3) 0 0 3px" }
                          : {}
                      }
                    >
                      <EditableText value={day.name ?? ""} onChange={name => update({ name })} />
                    </p>
                    <p
                      className="float-right px-1 text-sm text-white bg-black rounded-sm bg-opacity-15"
                      style={{ textShadow: "rgba(0, 0, 0, 0.3) 0 0 3px" }}
                    >
                      {date}
                    </p>
                  </div>
                  <h2
                    className={`text-sm font-bold text-white ${colorInfo.labelBackground} rounded-sm text-center px-1 size`}
                  >
                    <EditableText
                      value={day.description ?? ""}
                      onChange={description => update({ description })}
                      placeholder="Description"
                    />
                  </h2>
                  <button
                    data-html2canvas-ignore
                    onClick={deleteDay}
                    className="opacity-0 group-hover:opacity-100 absolute top-1/2 right-1 transform -translate-y-1/2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center font-bold"
                  >
                    &times;
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      </div>
      <details className="p-4 print:hidden">
        <summary className="p-2 bg-gray-100 border border-gray-500 border-solid rounded cursor-pointer">
          Edit
        </summary>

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
