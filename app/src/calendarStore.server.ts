import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { put, get, del, BlobPreconditionFailedError } from "@vercel/blob";
import sharp from "sharp";
import { parsePlan, photoId, type Plan, type Access } from "./saved";

export const fail = (status: number, message: string): never => { throw new CalendarError(status, message); };
export class CalendarError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
const secret = () => randomBytes(32).toString("base64url");
const identifier = () => randomBytes(16).toString("hex");
const digest = (key: string) => createHash("sha256").update(key).digest();
export function equalSecret(a: string, b: string) { return timingSafeEqual(digest(a), digest(b)); }
type Calendar = { plan: Plan; viewKey: string; editHash: string; writes: number; day: string };
export async function readBlob(path: string, fetchBlob = get) {
  // Compressed JSON can have a weak HTTP ETag that Blob rejects on conditional writes.
  const obj = await fetchBlob(path, {access:"private", useCache:false, headers: { "Accept-Encoding": "identity" }});
  if (obj?.statusCode !== 200) return null;
  if (path.endsWith(".json") && (!obj.blob.etag || obj.blob.etag.startsWith("W/"))) {
    await obj.stream.cancel();
    throw new CalendarError(503, "Storage did not return a strong revision. Please retry.", "revision_unavailable");
  }
  return { stream: obj.stream, etag: obj.blob.etag };
}
export const blobStore = {
  read: (path: string) => readBlob(path),
  async write(path: string, data: string | Buffer, contentType: string, etag?: string) {
    try {
      return (await put(path, data, {access:"private", contentType, addRandomSuffix:false, ...(etag ? {ifMatch:etag} : {})})).etag;
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError) throw new CalendarError(409, "Storage rejected the revision. Reload before retrying.", "storage_precondition");
      throw e;
    }
  },
  remove: (path: string) => del(path),
};
const refs = (plan: Plan) => new Set(plan.events.map(e => photoId(e.image)).filter((id): id is string => !!id));
function validate(text: string, allowed: Set<string>) {
  if (Buffer.byteLength(text) > 128_000) return fail(413, "Calendar must fit in 128 KB.");
  let plan: Plan;
  try { plan = parsePlan(text); } catch (e) { return fail(400, (e as Error).message); }
  for (const event of plan.events) {
    if (!event.image || /^https?:\/\//i.test(event.image)) continue;
    if (!allowed.has(photoId(event.image) ?? "")) return fail(400, "Use an HTTP image URL or a photo already on this calendar.");
  }
  if (refs(plan).size > 64) return fail(400, "A calendar can hold 64 photos.");
  return plan;
}
export async function preparePhoto(input: Uint8Array) {
  if (input.length > 4_000_000) return fail(413, "Choose a photo under 4 MB.");
  try {
    const img = sharp(input, {limitInputPixels:50_000_000, failOn:"error"});
    const info = await img.metadata();
    if (!["jpeg","png","webp","heif"].includes(info.format ?? "") || (info.pages ?? 1) > 1) throw Error();
    return await img.rotate().resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).flatten({background:"#fff"}).jpeg({quality:80}).toBuffer();
  } catch { return fail(415, "Choose a still JPEG, PNG or WebP. If your HEIC cannot open, export it as JPEG on iPhone."); }
}
type Invite = { token: string; expires: string; used: number };
const invitePath = "invites/current.json";
const limit = 50;

function patchDay(plan: Plan, date: string | null, text: string) {
  const day = plan.events.find(item => item.date === date);
  if (!day) throw new CalendarError(409, "The day is missing. Reload the calendar.", "day_missing");
  let patch;
  try { patch = JSON.parse(text); } catch { return fail(400, "Invalid JSON."); }
  const { expected, changes } = patch ?? {};
  const record = (value: unknown) => !!value && typeof value === "object" && !Array.isArray(value);
  if (!record(expected) || !record(changes) || !Object.keys(changes).length)
    return fail(400, "Supply expected and changes for the fields being updated.");
  const fields = ["description", "colour", "name", "image"] as const;
  for (const field of Object.keys(changes)) {
    if (!fields.some(f => f === field) || !Object.prototype.hasOwnProperty.call(expected, field))
      return fail(400, "Unknown field or missing expected value.");
  }
  for (const field of fields) {
    if (!Object.prototype.hasOwnProperty.call(changes, field)) continue;
    const value = changes[field];
    const optional = field === "name" || field === "image";
    if (typeof value !== "string" && !(optional && value === null))
      return fail(400, "Invalid value for " + field);
    const current = day[field] ?? null;
    if (current !== expected[field] && current !== value)
      throw new CalendarError(409, date + " · " + field + " changed. Read the latest value before deciding.", "field_conflict");
    if (value === null) delete day[field];
    else Object.assign(day, { [field]: value });
  }
  return plan;
}

export function calendars(store = blobStore, now = () => new Date()) {
  async function currentInvite() {
    const obj = await store.read(invitePath);
    if (!obj) return null;
    const row: Invite = await new Response(obj.stream).json();
    if (!obj.etag || !/^invite\.[\w-]{43}$/.test(row.token) || !Number.isFinite(Date.parse(row.expires)) ||
        !Number.isInteger(row.used) || row.used < 0 || row.used > limit) {
      return fail(503, "Invite unavailable.");
    }
    return { row, etag: obj.etag };
  }

  async function saveInvite(row: Invite, etag?: string) {
    try {
      await store.write(invitePath, JSON.stringify(row), "application/json", etag);
    } catch (e) {
      if (e instanceof CalendarError && e.status === 409) return fail(409, "Invite changed. Please try again.");
      throw e;
    }
  }

  async function reserve(token: string) {
    if (!/^invite\.[\w-]{43}$/.test(token)) return fail(403, "Invalid invite.");
    const current = await currentInvite();
    if (!current || !equalSecret(current.row.token, token)) return fail(403, "Invalid or replaced invite.");
    const { row, etag } = current;
    if (now().getTime() >= Date.parse(row.expires)) return fail(410, "This invite has expired.");
    if (row.used >= limit) return fail(410, "All 50 calendars have been created.");
    // Reserve before writing the calendar. Never release an ambiguous write on a timeout.
    await saveInvite({ ...row, used: row.used + 1 }, etag);
  }
  const meta = (id: string) => `calendars/${id}/plan.json`;
  const photo = (id: string, key: string) => `calendars/${id}/photos/${key}.jpg`;
  const today = () => new Date().toISOString().slice(0,10);
  async function open(id: string, key: string, write = false) {
    if (!/^[0-9a-f]{32}$/.test(id) || !/^[\w-]{43}$/.test(key)) return fail(403,"Invalid or replaced link.");
    const obj = await store.read(meta(id));
    if (!obj) return fail(403,"Invalid or replaced link.");
    const row: Calendar = JSON.parse(await new Response(obj.stream).text());
    const access: Access = equalSecret(digest(key).toString("hex"), row.editHash) ? "edit" : "view";
    if (access === "view" && (write || !equalSecret(key,row.viewKey))) return fail(403,"Invalid link or edit permission required.");
    return {row, access, revision:obj.etag};
  }
  return {
    async invite(replace = false) {
      const current = await currentInvite();
      let row = current?.row;
      if (!row || replace) {
        const expiry = new Date(now().getTime());
        const month = expiry.getUTCMonth();
        expiry.setUTCFullYear(expiry.getUTCFullYear() + 10);
        if (month !== expiry.getUTCMonth()) expiry.setUTCDate(0);
        row = { token: "invite." + secret(), expires: expiry.toISOString(), used: 0 };
        await saveInvite(row, current?.etag);
      }
      return { token: row.token, expires: row.expires, remaining: limit - row.used };
    },
    async create(text: string, token: string) {
      const id = identifier(), editKey = secret(), viewKey = secret();
      const row: Calendar = { plan:validate(text,new Set()), viewKey, editHash:digest(editKey).toString("hex"), day:today(), writes:0 };
      await reserve(token);
      await store.write(meta(id),JSON.stringify(row),"application/json");
      return {id, editKey, viewKey};
    },
    async read(id: string, key: string) {
      const {row, access, revision} = await open(id,key);
      return {plan:row.plan, access, revision, ...(access === "edit" ? {viewKey:row.viewKey} : {})};
    },
    async image(id: string, key: string, asset: string) {
      const {row} = await open(id,key);
      if (!refs(row.plan).has(asset)) return fail(404,"Photo removed.");
      return (await store.read(photo(id,asset)))?.stream ?? fail(404,"Photo unavailable.");
    },
    async change(id: string, key: string, revision: string, op: string, readBody: () => Promise<Uint8Array>, date: string | null) {
      let payload: Uint8Array | undefined;
      const body = async () => payload ??= await readBody();
      for (let attempt = 0; ; attempt++) {
        try {
          return await commit(id, key, revision, op, body, date);
        } catch (e) {
          if (op !== "day" || attempt >= 3 || !(e instanceof CalendarError) ||
              e.code !== "storage_precondition") throw e;
          await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 40 + Math.random() * 50));
        }
      }
    },
  };

  async function commit(id: string, key: string, revision: string, op: string, readBody: () => Promise<Uint8Array>, date: string | null) {
    const current = await open(id,key,true);
    if (op === "day") revision = current.revision;
    if (!revision) throw new CalendarError(428, "Send X-Calendar-Revision or If-Match.", "revision_missing");
    if (revision !== current.revision) throw new CalendarError(409, "Calendar revision changed.", "revision_changed");
    const row = current.row;
    row.writes = (row.day === today() ? row.writes : 0) + 1;
    row.day = today();
    if (row.writes > 100) return fail(429,"Daily limit of 100 changes reached.");
    const old = refs(row.plan);
    let newKey: string | undefined, uploaded: string | undefined;
    if (op === "save") row.plan = validate(new TextDecoder().decode(await readBody()),old);
    else if (op === "day") {
      if (!date) return fail(400, "A date is required.");
      const before = JSON.stringify(row.plan);
      const patched = patchDay(row.plan, date, new TextDecoder().decode(await readBody()));
      row.plan = validate(JSON.stringify(patched), old);
      if (before === JSON.stringify(row.plan))
        return {plan:row.plan, revision, access:"edit" as const, viewKey:row.viewKey, editKey:undefined};
    }
    else if (op === "rotate-view") row.viewKey = secret();
    else if (op === "rotate-edit") { newKey = secret(); row.editHash = digest(newKey).toString("hex"); }
    else if (op === "photo") {
      const event = row.plan.events.find(e => e.date === date);
      if (!event) return fail(400,"Save this day before adding a photo.");
      const asset = identifier();
      event.image = "photo:" + asset;
      if (refs(row.plan).size > 64) return fail(400,"A calendar can hold 64 photos.");
      const bytes = await preparePhoto(await readBody());
      uploaded = photo(id,asset);
      await store.write(uploaded,bytes,"image/jpeg");
    } else return fail(400,"Unknown operation.");
    let next: string;
    try { next = await store.write(meta(id),JSON.stringify(row),"application/json",revision); }
    catch (e) {
      // A transport failure can arrive after the write succeeded. Only a definite conflict is safe to clean up.
      if (uploaded && e instanceof CalendarError && e.status === 409) await store.remove(uploaded);
      throw e;
    }
    const used = refs(row.plan);
    await Promise.allSettled([...old].filter(p => !used.has(p)).map(p => store.remove(photo(id,p))));
    return {plan:row.plan, revision:next, access:"edit" as const, viewKey:row.viewKey, editKey:newKey};
  }
}
