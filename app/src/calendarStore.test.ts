import { mergePlan } from "./mergePlan";
import { parsePlan } from "./saved";
import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { readBlob, CalendarError, calendars, preparePhoto } from "./calendarStore.server";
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
      if (tag && files.get(path)?.etag !== tag) throw new CalendarError(409,"Conflict","storage_precondition");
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

test("merge preserves new typing, other days, a changed photo and same-day independent fields", () => {
  const base = parsePlan(sample), local = parsePlan(sample), remote = parsePlan(sample);
  local.events[0].description = "New caption";
  remote.events[0].colour = "teal";
  remote.events[0].image = "photo:" + "0".repeat(32);
  remote.events.push({...remote.events[0],date:"2026-12-21"});
  const result = mergePlan(base,local,remote);
  assert.deepEqual(result.conflicts,[]);
  assert.deepEqual(result.plan.events[0],{...remote.events[0],description:"New caption"});
  assert.deepEqual(result.plan.events[1],remote.events[1]);
  assert.deepEqual(mergePlan(base,local,local).conflicts,[]);
});

test("competing field choices preserve unrelated edits and detect delete versus edit", () => {
  const base = parsePlan(sample), local = parsePlan(sample), remote = parsePlan(sample);
  local.events[0].colour = "red";
  local.title = "Winter break";
  remote.events[0].colour = "pink";
  remote.events[0].description = "Train";
  const { conflicts } = mergePlan(base,local,remote);
  assert.equal(conflicts.length,1);
  assert.equal(conflicts[0].field,"2026-12-20 · colour");
  for (const mine of [true,false]) {
    const result = mergePlan(base,local,remote,{[conflicts[0].field]:mine});
    assert.equal(result.plan.events[0].colour,mine?"red":"pink");
    assert.equal(result.plan.events[0].description,"Train");
    assert.equal(result.plan.title,local.title);
    assert.equal(result.conflicts.length,0);
  }
  local.events = [];
  assert.equal(mergePlan(base,local,remote).conflicts.length,1);
});

test("day API retries racing writes, rejects competing values and protects access", async () => {
  const api = calendars(memoryStore());
  const {id,editKey,viewKey} = await api.create(sample,(await api.invite()).token);
  const {revision} = await api.read(id,editKey);
  const change = (expected: object, changes: object, key = editKey) =>
    api.change(id,key,"","day",async()=>Buffer.from(JSON.stringify({expected,changes})),"2026-12-20");
  await assert.rejects(change({colour:"blue"},{colour:"red"},viewKey),status(403));
  await assert.rejects(change({},{colour:"red"}),status(400));
  await assert.rejects(change({colour:"blue"},{colour:"invalid"}),status(400));
  await assert.rejects(change({image:null},{image:"photo:"+"a".repeat(32)}),status(400));
  await Promise.all([change({colour:"blue"},{colour:"red"}),change({description:"Museum"},{description:"Park"})]);
  const updated = await api.read(id,editKey);
  assert.equal(updated.plan.events[0].colour,"red");
  assert.equal(updated.plan.events[0].description,"Park");
  assert.equal((await change({colour:"blue"},{colour:"red"})).revision,updated.revision);
  await assert.rejects(change({colour:"blue"},{colour:"green"}),{code:"field_conflict"});
  await assert.rejects(api.change(id,editKey,revision,"save",buf,null),{code:"revision_changed"});
  await assert.rejects(api.change(id,editKey,"","save",buf,null),{code:"revision_missing"});
});

test("private JSON requests identity encoding and fails closed on weak storage revisions", async () => {
  const read = (etag: string) => readBlob("tests/plan.json", async (_path, options) => {
    assert.equal(new Headers(options.headers).get("accept-encoding"), "identity");
    assert.equal(options.useCache, false);
    return {
      statusCode: 200, stream: new Response("{}").body!, headers: new Headers(),
      blob: { etag, url:"", pathname:"tests/plan.json", downloadUrl:"", contentType:"application/json",
        contentDisposition:"", cacheControl:"", uploadedAt:new Date(), size:2 }
    };
  });
  assert.equal((await read('"sample"'))?.etag, '"sample"');
  await assert.rejects(read('W/"sample"'), {code:"revision_unavailable"});
  await assert.rejects(read(""), {code:"revision_unavailable"});
});

test("moving the start date keeps independent edits on their grid days", () => {
  const base = parsePlan(sample), local = parsePlan(sample), remote = parsePlan(sample);
  local.start = local.events[0].date = "2026-12-22";
  remote.events[0].description = "Train";
  const result = mergePlan(base,local,remote);
  assert.deepEqual(result.conflicts,[]);
  assert.equal(result.plan.start,local.start);
  assert.deepEqual(result.plan.events,[{...remote.events[0],date:local.start}]);
});
