(() => {
'use strict';
const PREPARE_TIMEOUT_MS=180000, SEARCH_TIMEOUT_MS=28000;
let worker=null, sequence=0, modelReady=false, lastPrepareResult=null, lastProgressCallback=null;
const pending=new Map();
function record(level,event,details){try{globalThis.SalaryProDiagnostics?.record(level,event,details)}catch(_){}}
function recordError(event,error,details){try{globalThis.SalaryProDiagnostics?.recordError(event,error,details)}catch(_){}}
function nativeAndroid(){const cap=globalThis.Capacitor||globalThis.window?.Capacitor;try{return cap?.isNativePlatform?.()===true&&cap?.getPlatform?.()==='android'}catch(_){return false}}
function rejectPending(error){for(const [id,item] of pending){clearTimeout(item.timer);pending.delete(id);item.reject(error)}}
function resetWorker(error){const active=worker;worker=null;modelReady=false;lastPrepareResult=null;try{active?.terminate()}catch(_){}rejectPending(error||new Error('Sally offline worker was restarted.'))}
function handleMessage(event){
 const message=event?.data||{},item=pending.get(Number(message.id));if(!item)return;
 if(message.type==='progress'){if(typeof item.onProgress==='function'){try{item.onProgress(message.detail||{})}catch(_){}}return}
 clearTimeout(item.timer);pending.delete(Number(message.id));
 const durationMs=Math.max(0,Date.now()-item.startedAt);
 if(message.type==='result'){
  if(item.operation==='prepare'){modelReady=true;lastPrepareResult=message.result||null;record('info','sally.e5.worker.ready',{operation:'prepare',result:'ready',durationMs,warmupMs:Number(lastPrepareResult?.warmupMs)||0,worker:true,ready:true})}
  else record('info','sally.e5.worker.operation.completed',{operation:item.operation,result:'completed',durationMs,worker:true,ready:modelReady});
  item.resolve(message.result);return;
 }
 const error=new Error(String(message.message||'Sally offline worker operation failed.'));
 error.name=String(message.name||'SallyE5WorkerError');if(item.operation==='prepare')modelReady=false;
 recordError('sally.e5.worker.operation.failed',error,{operation:item.operation,durationMs,worker:true,online:navigator.onLine!==false});item.reject(error);
}
function getWorker(){
 if(worker)return worker;
 if(typeof globalThis.Worker!=='function')throw new Error('This WebView does not support Web Workers. Update Android System WebView to use responsive offline semantic search.');
 const base=typeof document!=='undefined'&&document.baseURI?document.baseURI:globalThis.location?.href;
 if(!base)throw new Error('Cannot resolve the local Sally worker URL.');
 const url=new URL('./sally-e5-worker.js',base),created=new Worker(url.href,{name:'Salary Pro Sally E5'});
 created.onmessage=handleMessage;
 created.onerror=event=>{const error=new Error(String(event?.message||'Sally E5 Web Worker could not load or execute.'));error.name='SallyE5WorkerRuntimeError';recordError('sally.e5.worker.crashed',error,{worker:true,online:navigator.onLine!==false});resetWorker(error)};
 created.onmessageerror=()=>{const error=new Error('Sally E5 Web Worker returned an unreadable message.');error.name='SallyE5WorkerMessageError';recordError('sally.e5.worker.message_failed',error,{worker:true});resetWorker(error)};
 worker=created;record('info','sally.e5.worker.started',{operation:'create',result:'started',worker:true,online:navigator.onLine!==false});return worker;
}
function request(operation,payload,onProgress,timeoutMs){
 let target;try{target=getWorker()}catch(error){recordError('sally.e5.worker.start_failed',error,{operation,worker:true,online:navigator.onLine!==false});return Promise.reject(error)}
 const id=++sequence,startedAt=Date.now();
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{
   const error=new Error(operation==='search'?'Offline semantic search exceeded its 28-second worker limit. The chat remains available; retry the search.':'Offline Sally preparation exceeded its worker limit. Reopen Sally and retry preparation.');
   error.name='SallyE5WorkerTimeoutError';pending.delete(id);
   record('warn','sally.e5.worker.operation.timeout',{operation,timeoutMs,durationMs:Date.now()-startedAt,worker:true});reject(error);
   if(worker===target)resetWorker(new Error('Sally E5 worker terminated after an operation timeout.'));
  },timeoutMs);
  pending.set(id,{operation,resolve,reject,onProgress,timer,startedAt});
  record('info','sally.e5.worker.operation.started',{operation,result:'started',count:Array.isArray(payload?.documents)?payload.documents.length:0,worker:true,online:navigator.onLine!==false});
  try{target.postMessage({id,operation,payload:payload||{},isNativeAndroid:nativeAndroid()})}
  catch(error){clearTimeout(timer);pending.delete(id);recordError('sally.e5.worker.post_message_failed',error,{operation,worker:true});reject(error)}
 });
}
globalThis.SalaryProE5Model=Object.freeze({
 modelId:'Xenova/multilingual-e5-small',revision:'761b726dd34fb83930e26aab4e9ac3899aa1fa78',dtype:'q8',embeddingSize:384,
 isReady(){return !!worker&&modelReady},
 async prepare(onProgress){
  if(typeof onProgress==='function')lastProgressCallback=onProgress;
  if(worker&&modelReady)return lastPrepareResult||{ready:true,model:this.modelId,revision:this.revision,dtype:this.dtype,embeddingSize:this.embeddingSize,device:'wasm',provider:'wasm',worker:true};
  const result=await request('prepare',{},onProgress||lastProgressCallback,PREPARE_TIMEOUT_MS);
  return Object.assign({},result||{},{worker:true});
 },
 async search(query,documents){
  if(!Array.isArray(documents)||documents.length<2||documents.length>8)throw new Error('Offline semantic search accepts between 2 and 8 saved passages.');
  if(!worker||!modelReady)await this.prepare(lastProgressCallback);
  const result=await request('search',{query:String(query||''),documents},null,SEARCH_TIMEOUT_MS);
  return Object.assign({},result||{},{worker:true});
 }
});
})();