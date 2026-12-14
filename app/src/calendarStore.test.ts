import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { CalendarError, calendars, preparePhoto } from "./calendarStore.server";
import { photoId } from "./saved";

function memoryStore() {
  const files = new Map<string,{ data:Buffer; etag:string }>();
  let revision = 0;
  return {
    files,
    async read(path:string) {
      const f = files.get(path);
      return f ? {stream:new Response(new Uint8Array(f.data)).body!, etag:f.etag} : null;
    },
    async write(path:string, data:string | Buffer, _type:string, tag?:string) {
      if (tag && files.get(path)?.etag !== tag) throw new CalendarError(409,"Conflict");
      const etag = String(++revision);
      files.set(path,{data:Buffer.from(data),etag}); return etag;
    },
    async remove(path:string) {files.delete(path);},
  };
}
const sample = JSON.stringify({version:1,title:"Winter",start:"2026-12-20",events:[{date:"2026-12-20",description:"Museum",colour:"blue"}]});
const buf = async()=>Buffer.from(sample);
const status = (code:number) => (e:unknown)=>e instanceof CalendarError && e.status===code;

test("view and edit links are independent, revocable and never grant cross-calendar access",async()=>{
  const api = calendars(memoryStore());
  const {id,editKey,viewKey} = await api.create(sample, (await api.invite()).token);
  const other = await api.create(sample, (await api.invite()).token);
  const view = await api.read(id,viewKey);
  assert.deepEqual(Object.keys(view).sort(),["access","plan","revision"]);
  await assert.rejects(api.read(other.id,editKey),status(403));
  for (const op of ["save","rotate-view","rotate-edit","photo"])
    await assert.rejects(api.change(id,viewKey,view.revision,op,buf,null),status(403));
  const next = await api.change(id,editKey,view.revision,"rotate-view",buf,null);
  await assert.rejects(api.read(id,viewKey),status(403));
  assert.equal((await api.read(id,next.viewKey)).access,"view");
  const edit = await api.change(id,editKey,next.revision,"rotate-edit",buf,null);
  await assert.rejects(api.read(id,editKey),status(403));
  assert.equal((await api.read(id,edit.editKey!)).access,"edit");
  assert.equal((await api.read(id,next.viewKey)).access,"view");
});
test("two saves from one revision commit once",async()=>{
  const api = calendars(memoryStore());
  const {id,editKey} = await api.create(sample, (await api.invite()).token);
  const {revision} = await api.read(id,editKey);
  const results = await Promise.allSettled([1,2].map(()=>api.change(id,editKey,revision,"save",buf,null)));
  assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
  assert.ok(results.some(x=>x.status==="rejected" && status(409)(x.reason)));
});
test("private photos are decoded, stripped, scoped and removed on save",async()=>{
  const store = memoryStore(), api=calendars(store);
  const file = await sharp({create:{width:16,height:10,channels:3,background:"orange"}}).withMetadata().jpeg().toBuffer();
  assert.ok((await sharp(file).metadata()).exif);
  const {id,editKey,viewKey} = await api.create(sample, (await api.invite()).token);
  const {revision} = await api.read(id,editKey);
  const uploaded = await api.change(id,editKey,revision,"photo",async()=>file,"2026-12-20");
  const asset = photoId(uploaded.plan.events[0].image)!;
  const returned = await new Response(await api.image(id,viewKey,asset)).arrayBuffer();
  assert.equal((await sharp(Buffer.from(returned)).metadata()).exif,undefined);
  await assert.rejects(api.image(id,"x".repeat(43),asset),status(403));
  await assert.rejects(api.create(JSON.stringify(uploaded.plan), (await api.invite()).token),status(400));
  await api.change(id,editKey,uploaded.revision,"save",buf,null);
  await assert.rejects(api.image(id,viewKey,asset),status(404));
  assert.deepEqual([...store.files.keys()].sort(), [`calendars/${id}/plan.json`, "invites/current.json"]);
  await assert.rejects(preparePhoto(Buffer.from("<svg/>")),status(415));
  await assert.rejects(preparePhoto(new Uint8Array(4000001)),status(413));
});

test("one shared invite, 50 slots including simultaneous last use, no read access", async () => {
  const api = calendars(memoryStore());
  await assert.rejects(api.create(sample, "old-creation-key"), status(403));
  await assert.rejects(api.create(sample, "invite." + "x".repeat(43)), status(403));
  const invite = await api.invite();
  const grant = invite.token;
  assert.deepEqual(await api.invite(), invite);
  await assert.rejects(api.create("{}", grant), status(400));
  await assert.rejects(api.create(sample, invite.token + "x"), status(403));
  assert.equal((await api.invite()).remaining, 50);
  const first = await api.create(sample, grant);
  await assert.rejects(api.read(first.id, invite.token), status(403));
  for (let i = 1; i < 49; i++) await api.create(sample, grant);
  const attempts = await Promise.allSettled([api.create(sample, grant), api.create(sample, grant)]);
  assert.equal(attempts.filter(r => r.status === "fulfilled").length, 1);
  assert.equal((await api.invite()).remaining, 0);
  await assert.rejects(api.create(sample, grant), status(410));
  assert.equal((await api.read(first.id, first.editKey)).access, "edit");
});

test("replacement and ten-year expiry preserve existing calendars", async () => {
  let clock = new Date("2026-12-14T12:00:00Z");
  const api = calendars(memoryStore(), () => clock);
  const old = await api.invite();
  const { token, expires } = await api.invite(true);
  assert.equal(expires, "2036-12-14T12:00:00.000Z");
  await assert.rejects(api.create(sample, old.token), status(403));
  clock = new Date(Date.parse(expires) - 1);
  const created = await api.create(sample, token);
  clock = new Date(expires);
  await assert.rejects(api.create(sample, token), status(410));
  assert.equal((await api.read(created.id, created.viewKey)).access, "view");
});
