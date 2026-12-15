#!/usr/bin/env node
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));

const expectedVersion=pkg.version;
assert.match(expectedVersion,/^\d+\.\d+\.\d+$/,'App package version must use semantic versioning');
assert.ok(html.includes('meta name="application-version" content="'+expectedVersion+'"'),'HTML application version must match package.json');

const helperStart=html.indexOf('async function retrySallyAppCheckForCloudAI(signal){');
const helperEnd=html.indexOf('async function saveFirebaseConfig(){',helperStart);
assert.ok(helperStart>=0&&helperEnd>helperStart,'Sally App Check retry helper must be defined before Firebase settings actions');
const helper=html.slice(helperStart,helperEnd);
assert.ok(helper.includes('if(fbAppCheckReady)return true'),'Retry helper must preserve an already-ready App Check instance');
assert.ok(helper.includes('if(!isNativeCapacitor())return false'),'Retry helper must only target the native attestation flow');
assert.ok(helper.includes('/-3|NETWORK_ERROR|network|unable to obtain integrity details/i'),'Retry helper must retry only transient network-related Play Integrity failures');
assert.ok(helper.includes('const retryDelays=[5000,10000]'),'Retry helper must use bounded exponential backoff delays');
assert.ok(helper.includes('signal?.aborted'),'Retry helper must stop when the active Sally request is aborted');
assert.ok(helper.includes("signal?.addEventListener('abort',finish"),'Retry wait must subscribe to the AbortSignal');
assert.ok(helper.includes('await loadFirebase()'),'Retry helper must rerun the existing Firebase initialization path');
assert.ok(helper.includes('if(!navigator.onLine)'),'Retry helper must stop when the device is offline');
assert.ok(helper.includes('sallyAppCheckRetryCooldownUntil=Date.now()+30000'),'Repeated failures must apply a cooldown');
assert.ok(!helper.includes('debugToken')&&!helper.includes('DebugAppCheckProvider'),'Retry helper must not weaken App Check with a debug provider');

const cloudStart=html.indexOf('async function sallyAskCloudAI(question,researchContext=null){');
const cloudEnd=html.indexOf('\nfunction ',cloudStart+1);
assert.ok(cloudStart>=0&&cloudEnd>cloudStart,'Sally Cloud AI request handler must exist');
const cloud=html.slice(cloudStart,cloudEnd);
assert.ok(cloud.includes('await retrySallyAppCheckForCloudAI(controller.signal)'),'Sally Cloud AI must invoke the transient App Check retry with its request AbortSignal');
const progressIndex=cloud.indexOf('streamTarget=sallyCreateStreamingMessage()');
const stopIndex=cloud.indexOf("stopButton.classList.remove('hidden')");
const retryIndex=cloud.indexOf('retrySallyAppCheckForCloudAI(controller.signal)');
assert.ok(progressIndex>=0&&stopIndex>progressIndex&&retryIndex>stopIndex,'Sally must show its thinking state and Stop control before the App Check retry wait');
assert.ok(cloud.includes('if(!recovered)throw new Error'),'Sally Cloud AI must remain protected when App Check retry fails');
assert.ok(cloud.includes('if(!isCurrent())return'),'A superseded Sally request must not continue after an async App Check retry');
assert.ok(cloud.includes('if(!fbAppCheckReady)'),'Sally Cloud AI must still require App Check readiness');

process.stdout.write('PASS V'+expectedVersion+' package and HTML versions agree\n');
process.stdout.write('PASS Play Integrity NETWORK_ERROR (-3) receives bounded retry with 5s/10s backoff\n');
process.stdout.write('PASS Firebase App Check remains mandatory; no debug-provider or bypass fallback\n');
process.stdout.write('PASS Sally Cloud AI retries transient App Check failures before using Gemini\n');
