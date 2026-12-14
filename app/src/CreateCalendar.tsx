import { useState } from "react";
import type { Plan } from "./saved";
export function CreateCalendar({plan}: {plan: () => Plan}) {
  const [key,setKey] = useState(""), [message,setMessage] = useState(""), [busy,setBusy] = useState(false);
  const [invite, setInvite] = useState<{ token: string; remaining: number; expires: string }>();
  async function manage(replace = false) {
    if (replace && !confirm("Disable the current invite and issue a new 10-year link for 50 calendars? Existing calendars will still work.")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/calendar/invite" + (replace ? "?op=replace" : ""), {
        method: "POST", headers: { Authorization: "Bearer " + key }, referrerPolicy: "no-referrer",
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      setInvite(result);
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  const link = invite ? location.origin + "/invite#" + invite.token : "";
  return <details className="p-4"><summary>Save as shared calendar</summary>
    <p>Create a saved copy with separate view and edit links.</p>
    <label>Creation key <input type="password" autoComplete="off" className="border" value={key} onChange={e=>{setKey(e.target.value); setInvite(undefined); setMessage("");}} disabled={busy} /></label>
    <button disabled={busy || !key} className="ml-3 underline" onClick={async()=>{
      setBusy(true);
      try {
        const response = await fetch("/api/calendar/new",{method:"POST",referrerPolicy:"no-referrer",headers:{Authorization:"Bearer "+key},body:JSON.stringify(plan())});
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        location.assign("/c/"+result.id+"#"+result.editKey);
      } catch(e) { setMessage((e as Error).message); } finally {setBusy(false);}
    }}>Create shared calendar</button>
    <button type="button" className="ml-3 underline" disabled={busy || !key} onClick={()=>manage()}>
      {invite ? "Refresh invite" : "Get invite link"}
    </button>
    {invite && <div className="mt-3 space-y-2 rounded-lg border bg-white p-4">
      <strong>{invite.remaining} of 50 calendars left · Expires {new Date(invite.expires).toLocaleDateString()}</strong>
      <p>Anyone with this link can create calendars. It gives no access to existing ones.</p>
      <input aria-label="Invite link" className="w-full rounded border p-2" readOnly value={link} onFocus={e=>e.target.select()} />
      <button className="mr-4 underline" onClick={async()=>{
        try { await navigator.clipboard.writeText(link); setMessage("Invite copied."); }
        catch { setMessage("Select the invite link and copy it manually."); }
      }}>Copy invite</button>
      <button className="text-red-700 underline" disabled={busy} onClick={()=>manage(true)}>Replace invite</button>
    </div>}
    <p role="status">{message}</p></details>;
}
