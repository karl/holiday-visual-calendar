# Holiday Visual Calendar

Open the [calendar](https://holiday-visual-calendar.vercel.app/), expand **Edit**, and enter a title, start date and events. Click a card’s description or name to edit it, or use the plus button to append a day. Print from your browser. Copy the address bar to share a snapshot. Later edits produce a different URL. Anyone with the link can read its contents.

## Build a share URL

The root route reads these query parameters:

- `title` is the calendar heading. The default is Holiday Calendar.
- `start` is the first calendar date, in `YYYY-MM-DD` format. Set it explicitly for a reproducible snapshot. If omitted, the app uses the current date.
- `events` is one text row per consecutive calendar day, starting at `start`. Join rows with a newline. Separate fields with exactly a comma followed by a space.

| Row | Interpretation |
| --- | --- |
| `description, colour` | Basic card |
| `description, colour, image` | Third field alone is always an image |
| `description, colour, name, image` | Fourth field supplies the image and enables the name |

Colour values are `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, and `pink`. Missing or unrecognised colours normally render blue. Outer whitespace is trimmed before rows are split. There is no field quoting. A comma-space or newline inside a field, or a name without an image, requires the JSON format below.

Encode each whole parameter value once with `URLSearchParams`. A newline becomes `%0A`, a space becomes `+` or `%20`, and a literal ampersand becomes `%26`. Encoding a delimiter inside a field does not escape it from the row parser.

[Open a synthetic two-day calendar](https://holiday-visual-calendar.vercel.app/?title=Winter+break&start=2026-12-20&events=Museum%2C+blue%0APark+%26+picnic%2C+green)

## Copy or import JSON (version 1)

Expand **Edit**, open **Calendar JSON**, and choose **Copy JSON** to put the current plan in the text box and on the clipboard. To replace the calendar, paste a complete plan in that box and choose **Import JSON**. A validation error leaves the current calendar and URL intact.

```json
{
  "version": 1,
  "title": "Winter break",
  "start": "2026-12-20",
  "events": [
    { "date": "2026-12-20", "description": "Museum, then lunch", "colour": "blue", "name": "Guide" },
    { "date": "2026-12-22", "description": "Park & picnic", "colour": "green" }
  ]
}
```

Each event requires a unique real date, a description string and a palette colour. Optional `name` and `image` (image URL) are independent strings. Dates can arrive in any order. Missing dates before or between cards remain blank. An empty events array is valid. The supported span is 3,660 days including the start date.

On import the URL keeps `title` and `start` and stores the compact JSON events array as a single URL-encoded `eventsV1` parameter. This parameter takes precedence over legacy `events`. Inline edits also use it when the original row format cannot represent their values. Use the JSON box to edit all fields on these calendars.

## Local review

Run `npm ci` and `npm run dev`. Open the local URL shown by Vite. Use `npm run typecheck` and `npm run build` for static and production checks.
