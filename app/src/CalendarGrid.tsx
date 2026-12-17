import { addDays, format, getDay } from "date-fns";
import { useRef, useState, type RefObject } from "react";
import { palette, type Day, type DayColor } from "./calendarJson";
import { EditableText } from "./EditableText";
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

const placeholderDay: Day = {type:"addPlaceholder"};
export function CalendarGrid({title,setTitle,startDate,parsedDays,saveDays,calendarRef,editable,structured,choosePhoto,resolveImage}: {
  resolveImage?: (image?: string) => string | undefined;
  choosePhoto?: (date: string) => void;
  title:string; setTitle:(title:string)=>void; startDate:Date; parsedDays:Day[]; saveDays:(days:Day[])=>void;
  calendarRef:RefObject<HTMLDivElement>; editable:boolean; structured:boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dropIndex, setDropIndex] = useState<number>();
  const [source, setSource] = useState(0);
  const [destination, setDestination] = useState(0);
  const [mode, setMode] = useState<"options" | "move" | "duplicate">("options");
  const label = (index: number) => format(addDays(startDate, index), "EEE d MMM yyyy");

  function openOptions(index: number) {
    setSource(index);
    setDestination(index + 1 < 3660 ? index + 1 : 0);
    setMode("options");
    dialog.current?.showModal();
  }

  function transfer(from: number, to: number, duplicate: boolean) {
    const original = parsedDays[from];
    if (!editable || !original || original.type || from === to || to < 0 || to >= 3660) return;
    const target = parsedDays[to];
    if (duplicate && (target?.image || target?.name || target?.description) &&
        !window.confirm("Replace the contents of " + label(to) + "?")) return;
    const next = [...parsedDays];
    next[to] = { ...original };
    if (!duplicate) next[from] = target ?? { description: "", color: "blue" };
    saveDays(next);
    dialog.current?.close();
  }

  function editDay(change: Day) {
    const next = [...parsedDays];
    next[source] = change;
    saveDays(next);
    dialog.current?.close();
  }

  function deleteDay() {
    if (!window.confirm("Delete " + label(source) + "?" +
      (structured ? "" : " Later days will move back one date."))) return;
    if (structured) {
      editDay({ type: "blank" });
    } else {
      saveDays(parsedDays.filter((_, i) => i !== source));
      dialog.current?.close();
    }
  }

  function dayAt(event: React.PointerEvent<HTMLButtonElement>) {
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-day-index]");
    if (!cell || !calendarRef.current?.contains(cell)) return;
    return Number(cell.getAttribute("data-day-index"));
  }

  function dropTarget(index: number) {
    if (!editable || index < 0 || index >= 3660) return {};
    return {
      "data-day-index": index,
      "data-drop": dropIndex === index ? "active" : undefined,
    };
  }

  function stopDrag() {
    dragStart.current = null;
    setDragging(false);
    setDropIndex(undefined);
  }

  const days = [...parsedDays, ...(editable ? [placeholderDay] : [])];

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
    <>
      <div ref={calendarRef} className="holiday-calendar flow-root [&_[data-drop=active]]:ring-4 [&_[data-drop=active]]:ring-blue-600">
      <h1 className="m-6 text-5xl font-bold text-center text-gray-800 print:hidden">
        {editable ? <EditableText value={title} onChange={setTitle} placeholder="Title" /> : title}
      </h1>
      <div
        className="flex flex-col gap-2 p-4 print:block print:p-0"
        style={{ WebkitPrintColorAdjust: "exact" }}
      >
        {weeks.map((week, weekIndex) => (
          <div
            data-export-empty={week.some(day => day.type === "addPlaceholder") && week.every(day => day.type) || undefined}
            key={weekIndex}
            className="calendar-week flex justify-center gap-2 break-inside-avoid-page"
          >
            {week.map((day, dayIndex) => {
              const index = weekIndex * 7 + dayIndex - numPaddingDaysBeginning;
              if (day.type === "blank") {
                return <div key={dayIndex} className="size-40" {...(index < parsedDays.length ? dropTarget(index) : {})} />;
              }

              if (day.type === "addPlaceholder") {
                return (
                  <button
                    {...dropTarget(index)}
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

              const image = resolveImage ? resolveImage(day.image) : day.image;
              const update = (change: Partial<Day>) =>
                saveDays(parsedDays.map((item, i) => i === index ? { ...item, ...change } : item));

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
                  {...dropTarget(index)}
                  className={`group size-40 rounded-md ${colorInfo.background} border-solid border-4 ${colorInfo.border} p-1 flex flex-col justify-between bg-cover bg-center relative`}
                  style={{
                    backgroundImage: image ? `url(${JSON.stringify(image)})` : undefined,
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
                      {editable ? <EditableText value={day.name ?? ""} onChange={name => update({ name })} /> : day.name}
                    </p>
                    <div className="relative float-right">
                      <p
                        className="px-1 text-sm text-white bg-black rounded-sm bg-opacity-15"
                        style={{ textShadow: "rgba(0, 0, 0, 0.3) 0 0 3px" }}
                      >
                        {date}
                      </p>
                      {editable && (
                        <button
                          type="button"
                          data-html2canvas-ignore
                          className="absolute top-full mt-1 right-0 z-10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 rounded bg-white/90 px-2 py-1 text-sm leading-5 text-gray-800 cursor-grab touch-none select-none print:hidden"
                          aria-label={"Day options for " + label(index)}
                          title="Day options or drag to swap"
                          onClick={event => {
                            if (event.detail === 0) openOptions(index);
                          }}
                          onPointerDown={event => {
                            if (!event.isPrimary || event.button !== 0) return;
                            event.currentTarget.setPointerCapture(event.pointerId);
                            dragStart.current = { x: event.clientX, y: event.clientY };
                          }}
                          onPointerMove={event => {
                            const start = dragStart.current;
                            if (!start || !event.isPrimary) return;
                            if (!dragging && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) return;
                            setDragging(true);
                            setDropIndex(dayAt(event));
                          }}
                          onPointerUp={event => {
                            if (!dragStart.current || !event.isPrimary) return;
                            const target = dayAt(event);
                            stopDrag();
                            if (!dragging && target === index) openOptions(index);
                            else if (target !== undefined) transfer(index, target, false);
                          }}
                          onPointerCancel={stopDrag}
                          onLostPointerCapture={stopDrag}
                        >•••</button>
                      )}
                    </div>
                  </div>
                  {editable && choosePhoto && (
                    <button
                      type="button"
                      data-html2canvas-ignore
                      aria-label={`Choose photo for ${date}`}
                      title="Choose or replace photo"
                      className="flex-1 min-h-0 cursor-pointer rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 print:hidden"
                      onClick={() => choosePhoto(format(addDays(startDate, index), "yyyy-MM-dd"))}
                    />
                  )}
                  <h2
                    className={`text-sm font-bold text-white ${colorInfo.labelBackground} rounded-sm text-center px-1 size`}
                  >
                    {editable ? <EditableText
                      value={day.description ?? ""}
                      onChange={description => update({ description })}
                      placeholder="Description"
                    /> : day.description}
                  </h2>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      </div>
      {editable && (
        <dialog ref={dialog} aria-label="Day options" className="w-80 rounded-xl p-5 shadow-xl backdrop:bg-black/30">
          <div className="flex items-center justify-between mb-4">
            <strong>{label(source)}</strong>
            <button aria-label="Close day options" className="px-2 text-xl" onClick={() => dialog.current?.close()}>×</button>
          </div>
          {mode === "options" ? (
            <>
              <div className="grid grid-cols-4 gap-2 mb-4" aria-label="Day colour">
                {palette.map(colour => (
                  <button key={colour} aria-label={"Set colour to " + colour}
                    aria-pressed={parsedDays[source]?.color === colour}
                    className={`h-10 rounded-lg text-white ${colors[colour].labelBackground}`}
                    onClick={() => editDay({ ...parsedDays[source], color: colour })}>
                    {parsedDays[source]?.color === colour ? "✓" : ""}
                  </button>
                ))}
              </div>
              <button className="block w-full py-2 text-left" onClick={() => setMode("move")}>Move day</button>
              <button className="block w-full py-2 text-left" onClick={() => setMode("duplicate")}>Duplicate day</button>
              <button className="block w-full py-2 text-left text-red-700" onClick={() => {
                if (window.confirm("Clear the name, caption and photo for " + label(source) + "?")) {
                  editDay({ description: "", color: "blue" });
                }
              }}>Clear day</button>
              <button className="block w-full py-2 text-left text-red-700" onClick={deleteDay}>Delete day</button>
            </>
          ) : (
            <>
              <label>{mode === "move" ? "Swap with" : "Copy to"}
                <select className="block w-full border rounded p-2 mt-2 mb-4" value={destination}
                  onChange={event => setDestination(Number(event.target.value))}>
                  {days.map((item, index) => index !== source && index < 3660 && (
                    <option key={index} value={index}>{label(index)} {item.description}</option>
                  ))}
                </select>
              </label>
              <button className="rounded bg-blue-700 text-white px-3 py-2"
                onClick={() => transfer(source, destination, mode === "duplicate")}>
                {mode === "move" ? "Swap days" : "Copy day"}
              </button>
            </>
          )}
        </dialog>
      )}
    </>
  );
}
