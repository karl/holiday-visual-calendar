import { useEffect, useState } from "react";
import { format, parseISO } from "date-fns";
import { makePlan } from "../src/calendarJson";
import { privateHeaders } from "../src/saved";
import { Spinner } from "../src/CalendarControls";

export const headers = () => privateHeaders;

export default function Invite() {
  const [token, setToken] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [start, setStart] = useState("");
  useEffect(() => {
    setStart(format(new Date(), "yyyy-MM-dd"));
    const read = () => setToken(location.hash.slice(1));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  return <main className="flex min-h-screen items-center justify-center bg-sky-50 p-5 text-slate-800">
    <div className="w-full max-w-md space-y-5 rounded-2xl bg-white p-7 shadow-lg">
      <h1 className="text-2xl font-bold">Create your holiday calendar</h1>
      {token === undefined ? <Spinner /> : !token.startsWith("invite.") ?
        <p role="alert">Open the complete invitation link, including the part after #.</p> :
        <form className="space-y-4" onSubmit={async event => {
          event.preventDefault();
          if (busy) return;
          const data = new FormData(event.currentTarget);
          setBusy(true);
          setError("");
          try {
            const days = Array.from({ length: Number(data.get("days")) }, () => ({ description: "" }));
            const plan = makePlan(String(data.get("title")).trim() || "Holiday Calendar", parseISO(start), days);
            const response = await fetch("/api/calendar/new", {
              method: "POST", referrerPolicy: "no-referrer",
              headers: { Authorization: "Bearer " + token }, body: JSON.stringify(plan),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            location.replace("/c/" + result.id + "#" + result.editKey);
          } catch (e) { setError((e as Error).message); setBusy(false); }
        }}>
          <p className="text-sm text-slate-600">You'll get a private edit link. Bookmark it to return to your calendar. Share the view link with others.</p>
          <label className="block">Calendar title
            <input className="mt-1 block w-full rounded-lg border p-2" required name="title" defaultValue="Holiday Calendar" />
          </label>
          <label className="block">Start date
            <input className="mt-1 block w-full rounded-lg border p-2" required type="date" value={start} onChange={e=>setStart(e.target.value)} />
          </label>
          <label className="block">Number of days
            <input className="mt-1 block w-full rounded-lg border p-2" name="days" type="number" required min="1" max="366" defaultValue="7" />
          </label>
          <button className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 p-3 font-semibold text-white hover:bg-blue-800 disabled:opacity-60" disabled={busy}>
            {busy ? <><Spinner /> Creating calendar…</> : "Create calendar"}
          </button>
          {error && <p role="alert" className="text-red-700">{error}</p>}
        </form>}
    </div>
  </main>;
}
