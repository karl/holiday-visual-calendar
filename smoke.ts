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
    const {id,editKey}=await api.create(JSON.stringify({version:1,start:'2026-12-14',title:'test',events:[{date:'2026-12-14',description:'first',colour:'blue'}]}),token);
    const url='https://example.org/api/calendar/'+id;
    const headers={Origin:'https://example.org',Authorization:'Bearer '+editKey};
    const get=async()=>await (await loader({params:{id},context:{},request:new Request(url,{headers})})).json();
    stage='read';
    const state=await get();
    stage='save';
    const response=await action({params:{id},context:{},request:new Request(url+'?op=save',{method:'POST',headers:{...headers,'If-Match':state.revision},body:JSON.stringify({...state.plan,title:'updated'})})});
    const result=await response.json();
    const after=await get();
    console.log('Synthetic first save',response.status,result.code || '-', 'readback',after.plan.title==='updated','revision stable',after.revision===result.revision);
  } catch(e){ console.log('Synthetic failure',stage,(e as Error).name,(e as {status?:number}).status); }
  finally {await Promise.all([...files].map(p=>remove(p)))}
}
