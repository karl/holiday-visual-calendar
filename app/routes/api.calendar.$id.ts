import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { CalendarError, calendars, equalSecret, fail } from "../src/calendarStore.server";
import { privateHeaders } from "../src/saved";

async function body(request: Request, max: number) {
  if (Number(request.headers.get("content-length")) > max) return fail(413,"File or calendar too large.");
  const reader = request.body?.getReader();
  if (!reader) return fail(400,"Missing data.");
  const chunks = []; let size = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); return fail(413,"File or calendar too large."); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}
async function handle({request,params}: LoaderFunctionArgs | ActionFunctionArgs) {
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {status,headers:{...privateHeaders,"Content-Type":"application/json; charset=utf-8"}});
  try {
    if (!process.env.BLOB_READ_WRITE_TOKEN) return fail(503,"Private calendar storage has not been configured.");
    const id = params.id!, url = new URL(request.url), op = url.searchParams.get("op") ?? "save";
    const key = request.headers.get("authorization")?.replace(/^Bearer /,"") ?? "";
    const service = calendars();
    if (request.method === "GET") {
      const asset = url.searchParams.get("photo");
      if (asset) return new Response(await service.image(id,key,asset),{headers:{...privateHeaders,"Content-Type":"image/jpeg"}});
      return json(await service.read(id,key));
    }
    if (request.method !== "POST") return fail(405,"Use POST.");
    if (request.headers.get("origin") !== url.origin) return fail(403,"Same-origin request required.");
    if (id === "new" || id === "invite") {
      const creator = process.env.CALENDAR_CREATE_KEY;
      if (!creator || creator.length < 20) return fail(503, "Creation is unavailable.");
      const owner = equalSecret(creator, key);
      if (id === "invite") {
        if (!owner) return fail(403, "Only the owner can manage the invite.");
        return json(await service.invite(creator, op === "replace"));
      }
      if (!owner && !key.startsWith("invite.")) return fail(403, "A creation key or invite is required.");
      const text = (await body(request,128000)).toString();
      return json(await service.create(text, owner ? undefined : { owner: creator, token: key }), 201);
    }
    return json(await service.change(id,key,request.headers.get("if-match") ?? "",op,
      () => body(request,op === "photo" ? 4000000 : 128000), url.searchParams.get("date")));
  } catch (e) {
    return e instanceof CalendarError ? json({error:e.message},e.status) : json({error:"Storage unavailable. Check the latest saved version before retrying."},503);
  }
}
export const loader = handle;
export const action = handle;
