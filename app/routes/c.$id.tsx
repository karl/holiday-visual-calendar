import { CalendarControls, Spinner } from "../src/CalendarControls";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "@remix-run/react";
import { format, parseISO } from "date-fns";
import { CalendarGrid } from "../src/CalendarGrid";
import { makePlan, readPlan, type Day } from "../src/calendarJson";
import { parsePlan, photoId, privateHeaders, type CalendarState, type Plan } from "../src/saved";
import { saveCalendarImage } from "../src/saveCalendarImage";

export const headers = () => privateHeaders;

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
  const [photo, setPhoto] = useState<{file: File; date: string}>();
  const [conflict,setConflict] = useState(false);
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
      if (response.status === 409) setConflict(true);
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
      if (lock.current) return;
      try {
        const next: CalendarState = await (await call()).json();
        if (!live || lock.current) return;
        if (dirty) {
          if (next.revision !== saved?.revision) {setConflict(true);message("A newer version is available. Copy your draft before reloading.");}
        } else {setSaved(next);setPlan(next.plan);message("");}
      } catch(e) { if (live) message((e as Error).message); }
    }
    if (!saved) void refresh();
    window.addEventListener("focus",refresh);
    return ()=>{live=false;window.removeEventListener("focus",refresh);};
  },[key,call,dirty,saved]);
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
          headers: {"If-Match": saved.revision},
          body: JSON.stringify(plan),
        });
        const next: CalendarState = await response.json();
        setSaved(next);
        // Keep edits typed while this revision was in flight.
        setPlan(current => current === plan ? next.plan : current);
        message("Saved.");
      } catch (error) {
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
    if (!dirty && !saving && !photo && !busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving, photo, busy]);

  const mutate = useCallback(async function mutate(op: string, body?: BodyInit, extra = "") {
    if (!saved || lock.current) return;
    lock.current=true; working(true);
    try {
      const next = await (await call("?op="+op+extra,{method:"POST",headers:{"If-Match":saved.revision},body})).json();
      if (next.editKey) {history.replaceState(null,"","#"+next.editKey);setKey(next.editKey);}
      setSaved(next);setPlan(next.plan);setConflict(false);setManualLink("");message(op.startsWith("rotate") ? "Previous link revoked. Copy the replacement link." : "Saved.");
    } catch(e) {message((e as Error).message);} finally {lock.current=false;working(false);}
  }, [saved, call]);
  useEffect(() => {
    if (!photo) return;
    if (conflict || saveFailed || !editing) {
      setPhoto(undefined);
      return;
    }
    if (dirty || saving || busy || lock.current) return;
    setPhoto(undefined);
    message("Uploading photo…");
    void mutate("photo", photo.file, "&date=" + photo.date);
  }, [photo, dirty, saving, busy, conflict, saveFailed, editing, mutate]);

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
  const uploading = busy || !!photo;
  const photosLoaded = Object.keys(images).length === JSON.parse(assets).length;
  return <main>
    <div className="overflow-x-auto"><div className="min-w-[1200px]"><CalendarGrid title={plan.title} setTitle={title=>setPlan({...plan,title})}
      calendarRef={grid} startDate={parseISO(plan.start)} parsedDays={parsed.days} resolveImage={resolveImage} saveDays={updateDays} editable={editing && !uploading} choosePhoto={conflict || saveFailed ? undefined : choosePhoto} structured /></div></div>
    <div className="text-center text-sm text-slate-600 print:hidden">
      <p role="status" className="flex items-center justify-center gap-2 empty:hidden">
        {(saving || busy || loadingPhotos) && <Spinner />}
        {saving ? "Saving…" : dirty && !conflict && !saveFailed ? "Waiting to save…" :
          busy ? (status === "Uploading photo…" ? status : "Updating link…") : loadingPhotos ? "Loading photos…" : status}
      </p>
        {editing && saveFailed && dirty && !conflict && <button className="underline" onClick={()=>setSaveFailed(false)}>Retry save</button>}
        {editing && conflict && <button className="underline" onClick={()=>{setJson(JSON.stringify(plan,null,2));message("");setPlan(undefined);setSaved(undefined);setConflict(false);setSaveFailed(false);}}>Keep draft in JSON box and load latest</button>}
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
            setPhoto({file, date: photoDate.current});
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
