import { useState } from "react";
import type { Plan } from "./saved";
export function CreateCalendar({plan}: {plan: () => Plan}) {
  const [key,setKey] = useState(""), [message,setMessage] = useState(""), [busy,setBusy] = useState(false);
  return <details className="p-4"><summary>Save as shared calendar</summary>
    <p>Create a saved copy with separate view and edit links.</p>
    <label>Creation key <input type="password" autoComplete="off" className="border" value={key} onChange={e=>setKey(e.target.value)} /></label>
    <button disabled={busy || !key} className="ml-3 underline" onClick={async()=>{
      setBusy(true);
      try {
        const response = await fetch("/api/calendar/new",{method:"POST",referrerPolicy:"no-referrer",headers:{Authorization:"Bearer "+key},body:JSON.stringify(plan())});
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        location.assign("/c/"+result.id+"#"+result.editKey);
      } catch(e) { setMessage((e as Error).message); } finally {setBusy(false);}
    }}>Create shared calendar</button><p role="status">{message}</p></details>;
}
