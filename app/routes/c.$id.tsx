import { mergePlan } from "../src/mergePlan";
import { CalendarControls, Spinner } from "../src/CalendarControls";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "@remix-run/react";
import { format, parseISO } from "date-fns";
import { CalendarGrid } from "../src/CalendarGrid";
import { makePlan, readPlan, type Day } from "../src/calendarJson";
import { parsePlan, photoId, privateHeaders, type CalendarState, type Plan } from "../src/saved";
import { saveCalendarImage } from "../src/saveCalendarImage";

export const headers = () => privateHeaders;

class RevisionConflict extends Error {}

export default function SharedCalendar() {
  const {id} = useParams();
  const endpoint = "/api/calendar/"+id;
  const [key,setKey] = useState("");
  const [saved,setSaved] = useState<CalendarState>(), [plan,setPlan] = useState<Plan>();
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [status,message] = useState(""), [busy,working] = useState(false);
  const [json,setJson] = useState(""), [images,setImages] = useState<Record<string,string>>({});
  const photoInput = useRef<HTMLInputElement>(null);
  const photoDate = useRef("");
  const [photo, setPhoto] = useState<{file: File; date: string; image?: string}>();
  const [incoming, setIncoming] = useState<CalendarState>();
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const retries = useRef(0);
  const conflict = !!incoming;
  const merged = incoming && saved && plan ? mergePlan(saved.plan, plan, incoming.plan, choices) : undefined;
  const difference = merged?.conflicts[0];
  const [saving,setSaving] = useState(false);
  const [saveFailed,setSaveFailed] = useState(false);
  const [manualLink,setManualLink] = useState("");
  const grid = useRef<HTMLDivElement>(null), lock = useRef(false);
  const dirty = !!plan && JSON.stringify(plan) !== JSON.stringify(saved?.plan);
  const editing = saved?.access === "edit";
  const call = useCallback(async (query = "", init: RequestInit = {}) => {
    const response = await fetch(endpoint+query,{...init,cache:"no-store",referrerPolicy:"no-referrer",
      headers:{...init.headers,Authorization:"Bearer "+key}});
    if (!response.ok) {
      const error = await response.json().catch(()=>({}));
      if (response.status === 409) throw new RevisionConflict(error.error);
      if (response.status === 403) { setSaved(undefined); setPlan(undefined); setManualLink(""); }
      throw Error(error.error ?? "Calendar request failed.");
    }
    return response;
  },[endpoint,key]);
  useEffect(()=>{
    setKey(location.hash.slice(1));
    if (!location.hash) message("Open the complete view or edit link.");
    const changed = () => location.reload();
    window.addEventListener("hashchange",changed);
    return () => window.removeEventListener("hashchange",changed);
  },[]);
  useEffect(()=>{
    if (!key) return;
    let live = true;
    async function refresh() {
      if (lock.current || dirty || conflict || busy || saving || photo) return;
      try {
        const next: CalendarState = await (await call()).json();
        if (!live || lock.current) return;
        if (!dirty && !conflict) {setSaved(next);setPlan(next.plan);message("");}
      } catch(e) { if (live) message((e as Error).message); }
    }
    if (!saved) void refresh();
    window.addEventListener("focus",refresh);
    return ()=>{live=false;window.removeEventListener("focus",refresh);};
  },[key,call,dirty,saved,conflict,busy,saving,photo]);
  // Merge against the current draft, including typing that occurred during the failed save.
  useEffect(() => {
    if (!incoming || !merged || difference) return;
    if (JSON.stringify(incoming.plan) === JSON.stringify(merged.plan)) retries.current = 0;
    setSaved(incoming);
    // A removed private asset cannot be restored by its old ID.
    const available = new Set(incoming.plan.events.map(day => day.image));
    let missing = false;
    const events = merged.plan.events.map(day => {
      if (!photoId(day.image) || available.has(day.image)) return day;
      missing = true;
      return { ...day, image: incoming.plan.events.find(item => item.date === day.date)?.image };
    });
    if (missing) window.alert("A photo was removed by another editor. Please upload it again to restore it.");
    setPlan({ ...merged.plan, events });
    setIncoming(undefined);
    setChoices({});
    setSaveFailed(false);
    message(JSON.stringify(incoming.plan) === JSON.stringify(merged.plan) ? "Up to date." : "Merged changes.");
  }, [incoming, merged, difference]);

  const assets = JSON.stringify([...new Set(plan?.events.map(e=>photoId(e.image)).filter(Boolean) ?? [])].sort());
  useEffect(()=>{
    let live = true; const urls: string[] = [];
    setImages({});
    setLoadingPhotos(assets !== "[]");
    async function load() {
      const mapped: Record<string,string> = {};
      await Promise.all((JSON.parse(assets) as string[]).map(async asset=>{
        try {
          const blob = await (await call("?photo="+asset)).blob();
          if (live) { const url = URL.createObjectURL(blob); urls.push(url); mapped[asset]=url; }
        } catch(e) {if (live) message((e as Error).message);}
      }));
      if (live) { setImages(mapped); setLoadingPhotos(false); }
    }
    void load();
    return ()=>{live=false;urls.forEach(url=>URL.revokeObjectURL(url));};
  },[assets,call]);
  useEffect(() => {
    if (!editing || !saved || !plan || !dirty || conflict || busy || saving || saveFailed) return;
    const timer = window.setTimeout(async () => {
      if (lock.current) return;
      lock.current = true;
      setSaving(true);
      message("");
      try {
        const response = await call("?op=save", {
          method: "POST",
          headers: {"X-Calendar-Revision": saved.revision},
          body: JSON.stringify(plan),
        });
        const next: CalendarState = await response.json();
        retries.current = 0;
        setSaved(next);
        // Keep edits typed while this revision was in flight.
        setPlan(current => current === plan ? next.plan : current);
        message("Saved.");
      } catch (error) {
        if (error instanceof RevisionConflict && retries.current < 3) {
          retries.current++;
          try {
            const latest: CalendarState = await (await call()).json();
            if (latest.revision !== saved.revision) {
              setIncoming(latest);
              return;
            }
          } catch (refreshError) { error = refreshError; }
        }
        setSaveFailed(true);
        message((error as Error).message);
      } finally {
        lock.current = false;
        setSaving(false);
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [editing, saved, plan, dirty, conflict, busy, saving, saveFailed, call]);

  useEffect(() => {
    if (!dirty && !saving && !photo && !busy && !conflict) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving, photo, busy, conflict]);

  const mutate = useCallback(async function mutate(op: string, body?: BodyInit, extra = "") {
    if (!saved || lock.current) return;
    lock.current=true; working(true);
    try {
      let revision = saved.revision;
      let next: CalendarState & { editKey?: string };
      for (let attempt = 0; ; attempt++) {
        try {
          next = await (await call("?op="+op+extra,{method:"POST",headers:{"X-Calendar-Revision":revision},body})).json();
          break;
        } catch (error) {
          if (!(error instanceof RevisionConflict)) throw error;
          const latest: CalendarState = await (await call()).json();
          setSaved(latest);
          setPlan(latest.plan);
          if (op !== "photo" || attempt >= 3 || latest.revision === revision) throw error;
          const date = extra.slice("&date=".length);
          const before = saved.plan.events.find(e => e.date === date);
          const after = latest.plan.events.find(e => e.date === date);
          if (latest.plan.start !== saved.plan.start || !before || !after || before.image !== after.image)
            throw Error("The photo or day changed. Check the latest version and choose your photo again.");
          revision = latest.revision;
        }
      }
      if (next.editKey) {history.replaceState(null,"","#"+next.editKey);setKey(next.editKey);}
      setSaved(next);setPlan(next.plan);setManualLink("");message(op.startsWith("rotate") ? "Previous link revoked. Copy the replacement link." : "Saved.");
    } catch(e) {message((e as Error).message);} finally {lock.current=false;working(false);}
  }, [saved, call]);
  useEffect(() => {
    if (!photo) return;
    if (conflict) return;
    if (saveFailed || !editing) {
      setPhoto(undefined);
      return;
    }
    if (dirty || saving || busy || lock.current) return;
    setPhoto(undefined);
    const target = saved?.plan.events.find(e=>e.date===photo.date);
    if (!target || target.image !== photo.image) {
      message("Day or photo changed. Please choose the photo again.");
      return;
    }
    message("Uploading photo…");
    void mutate("photo", photo.file, "&date=" + photo.date);
  }, [photo, dirty, saving, busy, conflict, saveFailed, editing, mutate, saved]);

  async function copy(value: string, isLink = false) {
    try {await navigator.clipboard.writeText(value);message("Copied.");}
    catch {if (isLink) setManualLink(value);message("Select and copy the text.");}
  }
  if (!saved || !plan) return (
    <main className="flex min-h-[65vh] flex-col items-center justify-center gap-4 p-4 text-center font-medium text-slate-600" role="status">
      {!status && <Spinner large />}
      {status || "Opening calendar…"}
    </main>
  );
  const parsed = readPlan(JSON.stringify(plan));
  const link = (token: string) => location.origin + location.pathname + "#" + token;
  function resolveImage(image?: string) {
    const asset = photoId(image);
    return asset ? images[asset] : image;
  }

  function updateDays(days: Day[]) {
    if (plan) setPlan(makePlan(plan.title, parseISO(plan.start), days));
  }

  function choosePhoto(date: string) {
    photoDate.current = date;
    photoInput.current?.click();
  }
  const uploading = busy || !!photo || conflict;
  const photosLoaded = Object.keys(images).length === JSON.parse(assets).length;
  return <main>
    <div className="overflow-x-auto print:overflow-visible"><div className="min-w-[1200px] print:min-w-0"><CalendarGrid title={plan.title} setTitle={title=>setPlan({...plan,title})}
      calendarRef={grid} startDate={parseISO(plan.start)} parsedDays={parsed.days} resolveImage={resolveImage} saveDays={updateDays} editable={editing && !uploading} choosePhoto={conflict || saveFailed ? undefined : choosePhoto} structured /></div></div>
    <div className="text-center text-sm text-slate-600 print:hidden">
      <p role="status" className="flex items-center justify-center gap-2 empty:hidden">
        {(saving || busy || loadingPhotos) && <Spinner />}
        {saving ? "Saving…" : dirty && !conflict && !saveFailed ? "Waiting to save…" :
          busy ? (status === "Uploading photo…" ? status : "Updating link…") : loadingPhotos ? "Loading photos…" : status}
      </p>
        {editing && saveFailed && dirty && !conflict && <button className="underline" onClick={()=>{retries.current=0;setSaveFailed(false);}}>Retry save</button>}
        {editing && difference && <section role="alert" className="mx-auto my-3 max-w-xl space-y-2 rounded-lg border border-amber-400 bg-amber-50 p-4 text-left text-slate-900">
          <strong>Both editors changed {difference.field}</strong>
          <p>Choose a version. Your other changes will be kept.</p>
          {[true, false].map(mine => <button key={String(mine)}
            className="block w-full rounded border bg-white p-3 text-left hover:border-blue-500"
            onClick={()=>{retries.current=0;setChoices({...choices,[difference.field]:mine});}}>
            <strong>{mine ? "Keep mine" : "Use latest"}</strong>
            <span className="block max-h-32 overflow-auto break-all">{mine ? difference.mine : difference.latest}</span>
          </button>)}
        </section>}
    </div>
    <CalendarControls>
      {editing && <fieldset disabled={uploading} className="space-y-3">
        <label>Start date <input type="date" value={plan.start} onChange={e=>{
          if (e.target.value && format(parseISO(e.target.value),"yyyy-MM-dd") === e.target.value)
            setPlan(makePlan(plan.title,parseISO(e.target.value),parsed.days));
        }}/></label>
        <input
          ref={photoInput}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            if (file.size > 4_000_000) {
              message("Choose a photo under 4 MB. Export a smaller JPEG from iPhone Preview if needed.");
              return;
            }
            setPhoto({file, date: photoDate.current, image: plan.events.find(e=>e.date===photoDate.current)?.image});
          }}
        />
        <details><summary>Sharing links</summary><p>Anyone with the edit link can change the calendar and replace both links.</p>
          {(["view","edit"] as const).map(scope=><div key={scope}>
            <button className="underline mr-3" onClick={()=>copy(link(scope==="edit"?key:saved.viewKey!),true)}>Copy {scope} link</button>
            <button disabled={dirty || saving || conflict} className="underline" onClick={()=>{if(confirm("Revoke the existing "+scope+" link for everyone?")) void mutate("rotate-"+scope);}}>Replace {scope} link</button>
          </div>)}{manualLink && <input aria-label="Link to copy" value={manualLink} readOnly onFocus={e=>e.target.select()}/>}</details>
      </fieldset>}
      <details><summary>Calendar JSON</summary><textarea aria-label="Calendar JSON" className="w-full border font-mono" rows={5} value={json} onChange={e=>setJson(e.target.value)}/>
        <button className="underline mr-3" onClick={()=>{const text=JSON.stringify(plan,null,2);setJson(text);void copy(text);}}>Copy JSON</button>
        {editing && <button disabled={uploading} className="underline" onClick={()=>{try{setPlan(parsePlan(json));message("Imported.");}catch(e){message((e as Error).message);}}}>Import JSON</button>}</details>
      <button disabled={!photosLoaded || busy} className="border rounded px-3 py-1" onClick={async()=>{if(!grid.current)return;try{await saveCalendarImage(grid.current,plan.title);message("PNG downloaded.");}catch{message("PNG export failed.");}}}>Save image</button>
    </CalendarControls>
  </main>;
}
