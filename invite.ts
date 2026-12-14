import { writeFile } from "node:fs/promises";
import { calendars } from "./app/src/calendarStore.server";

const [, , origin, output, option] = process.argv;
if (!origin || !output || (option && option !== "--replace") ||
    !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin) || !process.env.BLOB_READ_WRITE_TOKEN) {
  throw Error("Set the correct private Blob token and run npx tsx invite.ts https://HOST.vercel.app OUTPUT_FILE [--replace]");
}

const { token, remaining, expires } = await calendars().invite(option === "--replace");
await writeFile(output, origin + "/invite#" + token + "\n", { flag: "wx", mode: 0o600 });
console.log("Private link saved. Remaining calendars:", remaining, "Expiry:", expires);
