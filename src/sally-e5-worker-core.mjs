export function installSallyE5Worker(scope, model) {
 if(!scope||typeof scope.addEventListener!=='function'||typeof scope.postMessage!=='function')throw new TypeError('A WorkerGlobalScope-like object is required.');
 if(!model||typeof model.prepare!=='function'||typeof model.search!=='function')throw new TypeError('The local Sally E5 model engine is not available in this worker.');
 let queue=Promise.resolve();
 async function execute(request){
  const id=Number(request.id),operation=String(request.operation||''),payload=request.payload||{};
  if(!Number.isSafeInteger(id)||id<=0)return;
  scope.__SALARY_PRO_NATIVE_ANDROID__=request.isNativeAndroid===true;
  const progress=detail=>scope.postMessage({id,type:'progress',detail:detail||{}});
  try{
   let result;
   if(operation==='prepare')result=await model.prepare(progress);
   else if(operation==='search'){
    const query=String(payload.query||'').trim(),documents=payload.documents;
    if(!query)throw new Error('Enter a Sinhala or English search query.');
    if(!Array.isArray(documents)||documents.length<2||documents.length>8)throw new Error('Offline semantic search accepts between 2 and 8 saved passages.');
    result=await model.search(query,documents);
   }else throw new Error('Unsupported Sally E5 worker operation.');
   scope.postMessage({id,type:'result',result});
  }catch(error){scope.postMessage({id,type:'error',name:String(error?.name||'Error'),message:String(error?.message||'Sally offline operation failed.').slice(0,360)})}
 }
 scope.addEventListener('message',event=>{
  const request=event?.data;if(!request||typeof request!=='object')return;
  const run=()=>execute(request);queue=queue.then(run,run);return queue;
 });
}