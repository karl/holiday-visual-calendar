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

## Saved calendars

Open the private invite, choose a title, start date and number of days, then select **Create calendar**. Bookmark the resulting edit URL. Under **Show controls → Sharing links**, copy the view link for readers. To convert a snapshot, copy its Calendar JSON, create a calendar with the invite, then import the JSON into the new calendar. Existing snapshot URLs are independent.

Owners issue one link using the private Vercel Blob store. Set BLOB_READ_WRITE_TOKEN only in a trusted environment for the corresponding deployment. Keep preview and production stores separate. From the project directory run `npx tsx invite.ts https://holiday-visual-calendar.vercel.app /private/path/invite.txt` using a new file outside the repository. For preview, use its deployment origin and preview store. The command retrieves the same invite and reports the remaining count and expiry. Append `--replace` to invalidate it and start a new ten-year period with 50 slots. This never affects previously created calendars. The private Blob record contains the invite, so protect storage access. Never put links or credentials in logs or commits.

Everyone using one invite shares its 50 slots. A slot is reserved before writing the calendar, so an interrupted write may use one. Agents can POST a version 1 JSON plan to /api/calendar/new with the matching Origin header and the complete fragment after # as the bearer token. No public endpoint issues invites.

Calendar links carry a random 256-bit key in the URL fragment. The app sends it only to the same-origin calendar API in the Authorization header. Photos are fetched through that API and displayed from browser object URLs. Opening a link again reads the current calendar directly from Blob. Saves and rotations are conditional on the ETag. A conflict keeps the unsaved draft available for copying or merging into the latest version.

Choose a saved date and upload one still photo of up to 4 MB and 50 megapixels. New uploads are decoded, oriented, resized to 1,600 pixels on the longest edge and saved as JPEG without original metadata. HEIC depends on the installed decoder. If it cannot open a photo, export a smaller JPEG on the iPhone. Each calendar supports 64 uploaded photos and 100 successful changes per UTC day. Removing the last reference blocks access immediately and attempts to delete the object. An interrupted write or failed deletion can leave a private, unreferenced object for manual cleanup. External HTTP(S) image URLs still load from their original hosts.

Copy JSON exports the plan. Uploaded photos use calendar-scoped photo IDs, so the JSON can restore references still attached to that calendar. It does not include the photo bytes. Save image exports a standalone PNG. Old query-string snapshot links still work.

## Concurrent editing and agents

Read /api/calendar/{id} with the edit bearer token. For a single existing date use POST /api/calendar/{id}?op=day&date=2026-12-20 with the same Authorization, matching Origin and a JSON body such as:

```json
{"expected":{"colour":"blue"},"changes":{"colour":"teal"}}
```

Include the original value of each changed field (description, colour, name or image). Use null for an absent name or image. Send only fields you intend to edit. This operation checks field values instead of a calendar revision, retries storage races and returns the new state. A 409 field_conflict or day_missing requires review. Never blindly retry with a different expected value.

Full saves, uploads and link rotations still require the exact revision from the latest response in X-Calendar-Revision (legacy If-Match also works). Send one revision header. Missing revisions return 428 revision_missing. A 409 revision_changed means the app read a different revision. A 409 storage_precondition means Blob rejected a conditional write. Re-read and compare to your original before retrying. The editor automatically merges independent draft changes and asks about overlapping edits.

Private JSON reads request identity encoding because a compressed response can carry a weak HTTP ETag. Never strip W/ or skip the storage precondition. If a strong revision is unavailable the server returns 503 revision_unavailable.

## Browser regression tests

Use Node 24. From a clean checkout run:

```sh
npm ci
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e
```

For a quick check run `npm run test:e2e -- --project=chromium`. For interactive debugging append `--ui` to that command. Playwright starts a compiled Remix app on 127.0.0.1:4184 and stops it afterwards. Leave that port free. Run one worker per server because each fixture resets the single invitation and storage. CI also runs typecheck, the Node tests and the normal production build. On a failed run download the report and use `npx playwright show-report <unpacked-directory>` to inspect screenshots and traces. Keep traces private because they include disposable local edit links.

The Playwright-only Vite config builds into .e2e-build. It replaces the Blob SDK with an in-memory store enforcing conditional writes and simulating weak ETags for compressed responses. Only this test build exposes the fixture reset route. Never deploy it. No Vercel token, production invite, family data or external images are required. Tests exercise the actual calendar API, Sharp image processing, autosave, sharing permissions, two-editor conflicts, exports, old snapshots and the week page. The iPhone project emulates touch and viewport in WebKit. Real iOS camera capture, HEIC decoding and hosted Blob behaviour still require separate checks.
