import { randomUUID } from 'node:crypto';
import { blobStore } from './app/src/calendarStore.server';
import { action, loader } from './app/routes/api.calendar.$id';

if(process.env.VERCEL_ENV==='preview' && process.env.VERCEL_GIT_COMMIT_REF==='feature/calendar-concurrency'){
  const prefix='tests/'+randomUUID()+'/';
  const {read,write,remove}=blobStore;
  const files=new Set<string>();
  blobStore.read=path=>read(prefix+path);
  blobStore.write=async(path,data,type,etag)=>{
    const tag=await write(prefix+path,data,type,etag);
    files.add(prefix+path);
    return tag;
  };
  blobStore.remove=path=>remove(prefix+path);
  const { calendars }=await import('./app/src/calendarStore.server');
  let stage='invite';
  try {
    const api=calendars();
    const {token}=await api.invite();
    stage='create';
    const {id,editKey}=await api.create(JSON.stringify({version:1,start:'2026-12-14',title:'test',events:Array.from({length:28},(_,i)=>({date:new Date(Date.UTC(2026,11,14+i)).toISOString().slice(0,10),description:'Synthetic calendar entry '+i,colour:'blue'}))}),token);
    const url='https://example.org/api/calendar/'+id;
    const headers={Origin:'https://example.org',Authorization:'Bearer '+editKey};
    const get=async()=>await (await loader({params:{id},context:{},request:new Request(url,{headers})})).json();
    stage='read';
    const state=await get();
    stage='save';
    console.log("Synthetic ETag",state.revision.length,state.revision.startsWith('W/'));
    state.plan.events.slice(0,5).forEach((e:any)=>e.colour='teal');
    const response=await action({params:{id},context:{},request:new Request(url+'?op=save',{method:'POST',headers:{...headers,'If-Match':state.revision},body:JSON.stringify({...state.plan,title:'updated'})})});
    const result=await response.json();
    const after=await get();
    console.log('Synthetic first save',response.status,result.code || '-', 'readback',after.plan.title==='updated','revision stable',after.revision===result.revision);
    const patch=async (field:string,expected:string,value:string)=>await action({params:{id},context:{},request:new Request(url+'?op=day&date=2026-12-21',{method:'POST',headers,body:JSON.stringify({expected:{[field]:expected},changes:{[field]:value}})})});
    const both=await Promise.all([patch('colour','blue','pink'),patch('description','Synthetic calendar entry 7','Changed')]);
    const last=await get();
    console.log('Synthetic day writes',both.map(r=>r.status).join(','),last.plan.events[7].description==='Changed',last.plan.events[7].colour==='pink');
  } catch(e){ console.log('Synthetic failure',stage,(e as Error).name,(e as {status?:number}).status); }
  finally {await Promise.all([...files].map(p=>remove(p)))}
}
