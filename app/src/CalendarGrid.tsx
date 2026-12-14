import { addDays, format, getDay } from "date-fns";
import type { RefObject } from "react";
import type { Day, DayColor } from "./calendarJson";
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
export function CalendarGrid({title,setTitle,startDate,parsedDays,saveDays,calendarRef,editable,structured,choosePhoto}: {
  choosePhoto?: (date: string) => void;
  title:string; setTitle:(title:string)=>void; startDate:Date; parsedDays:Day[]; saveDays:(days:Day[])=>void;
  calendarRef:RefObject<HTMLDivElement>; editable:boolean; structured:boolean;
}) {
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
      <div ref={calendarRef} className="flow-root">
      <h1 className="m-6 text-5xl font-bold text-center text-gray-800 print:hidden">
        {editable ? <EditableText value={title} onChange={setTitle} placeholder="Title" /> : title}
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
              const deleteDay = () => saveDays(!structured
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
                    backgroundImage: day.image ? `url(${JSON.stringify(day.image)})` : undefined,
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
                    <p
                      className="float-right px-1 text-sm text-white bg-black rounded-sm bg-opacity-15"
                      style={{ textShadow: "rgba(0, 0, 0, 0.3) 0 0 3px" }}
                    >
                      {date}
                    </p>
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
                  {editable && <button
                    data-html2canvas-ignore
                    onClick={deleteDay}
                    className="opacity-0 group-hover:opacity-100 absolute top-1/2 right-1 transform -translate-y-1/2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center font-bold"
                  >
                    &times;
                  </button>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      </div>
    </>
  );
}
