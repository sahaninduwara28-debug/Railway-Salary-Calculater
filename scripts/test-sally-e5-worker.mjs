import assert from 'node:assert/strict';
import { installSallyE5Worker } from '../src/sally-e5-worker-core.mjs';
const listeners=new Map(),messages=[],operations=[];let releaseFirstSearch;
const scope={addEventListener(name,callback){listeners.set(name,callback)},postMessage(message){messages.push(message)}};
const model={
 async prepare(onProgress){operations.push('prepare');onProgress({status:'warmup_started',provider:'wasm'});return {ready:true,warmupMs:480,provider:'wasm'}},
 async search(query,documents){operations.push('search:'+query);if(query==='slow')await new Promise(resolve=>{releaseFirstSearch=resolve});return {results:documents.slice(0,1).map(item=>({id:item.id,similarity:0.9}))}}
};
installSallyE5Worker(scope,model);
const onMessage=listeners.get('message');assert.equal(typeof onMessage,'function');
await onMessage({data:{id:1,operation:'prepare',payload:{},isNativeAndroid:true}});
assert.equal(scope.__SALARY_PRO_NATIVE_ANDROID__,true);
assert.ok(messages.some(item=>item.type==='progress'&&item.detail.status==='warmup_started'));
assert.deepEqual(messages.find(item=>item.type==='result'&&item.id===1).result,{ready:true,warmupMs:480,provider:'wasm'});
const first=onMessage({data:{id:2,operation:'search',payload:{query:'slow',documents:[{id:'saved-1'},{id:'saved-2'}]}}});
const second=onMessage({data:{id:3,operation:'search',payload:{query:'after',documents:[{id:'saved-3'},{id:'saved-4'}]}}});
await Promise.resolve();assert.deepEqual(operations,['prepare','search:slow']);
releaseFirstSearch();await Promise.all([first,second]);
assert.deepEqual(operations,['prepare','search:slow','search:after']);
assert.ok(messages.some(item=>item.id===2&&item.type==='result'));assert.ok(messages.some(item=>item.id===3&&item.type==='result'));
await onMessage({data:{id:4,operation:'search',payload:{query:'',documents:[]}}});
assert.equal(messages.find(item=>item.id===4&&item.type==='error')?.name,'Error');
console.log('PASS Sally E5 serial Worker protocol, native Android flag, progress and queued request handling.');