'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','www','index.html'),'utf8');
const start=html.indexOf('function isProfileGregorianLeapYear('),end=html.indexOf('\nfunction profileError(',start);
assert.ok(start>=0&&end>start,'NIC decoder block not found');
const elements={},mk=(value='')=>({value,dataset:{},textContent:'',className:'',listeners:{},addEventListener(k,fn){this.listeners[k]=fn}});
const sandbox={document:{getElementById:id=>elements[id]||null},user:null,profileStartupAuthOfflineFallback:false};
const api=vm.runInNewContext(html.slice(start,end)+'\n({decodeProfileNIC,bindProfileNICAutofill,profileDobGenderError,profilePhotoError})',sandbox);
const p0=html.indexOf('function profileError('),p1=html.indexOf('\n',p0),profileError=vm.runInNewContext(html.slice(p0,p1)+'\nprofileError');
function ok(n,d,g){const r=api.decodeProfileNIC(n);assert.equal(r.ok,true,n);assert.equal(r.dob,d,n);assert.equal(r.gender,g,n);return r}
function no(n){assert.equal(api.decodeProfileNIC(n).ok,false,String(n))}
ok('200130202939','2001-10-28','Male');ok('200176002220','2001-09-16','Female');ok('200006000010','2000-02-29','Male');ok('200056000010','2000-02-29','Female');ok('200136600000','2001-12-31','Male');
for(const s of ['V','Q','X'])assert.equal(ok('850140010'+s,'1985-01-14','Male').yearNeedsConfirmation,true);
for(const n of ['200106000010','200100000000','200136700000','200150000000','200186700000','209901000000','20013020293','123456789Z','12345678V','850 40010V','850140010V '])no(n);
for(const n of ['850140010V','850140010Q','850140010X','200130202939'])assert.equal(profileError({name:'Test User',nic:n,phone:'0712345678',employeeId:'EMP-1'}),'');
assert.notEqual(profileError({name:'Test User',nic:'850 40010V',phone:'0712345678',employeeId:'EMP-1'}),'');
assert.notEqual(api.profileDobGenderError({}),'DOB/Gender cannot be omitted');
assert.notEqual(api.profileDobGenderError({dob:'2000-02-29'}),'');
assert.notEqual(api.profileDobGenderError({gender:'Female'}),'');
assert.equal(api.profileDobGenderError({dob:'2000-02-29',gender:'Male'}),'');
assert.notEqual(api.profileDobGenderError({dob:'2001-02-29',gender:'Male'}),'');
assert.notEqual(api.profileDobGenderError({dob:String(new Date().getFullYear()+1)+'-01-01',gender:'Female'}),'');
assert.notEqual(api.profilePhotoError({}),'','Profile photo must be required');
assert.equal(api.profilePhotoError({photo:'data:image/jpeg;base64,AA=='}),'','Saved photo should pass');
assert.equal(api.profilePhotoError({},'data:image/jpeg;base64,AA=='),'','Selected photo should pass');
elements.nic=mk();elements.dob=mk();elements.gender=mk();elements.status=mk();api.bindProfileNICAutofill('nic','dob','gender','status');
elements.nic.value='200130202939';elements.nic.listeners.input();assert.equal(elements.dob.value,'2001-10-28');assert.equal(elements.gender.value,'Male');
assert.match(elements.status.textContent,/detected offline/i);elements.nic.value='850140010Q';elements.nic.listeners.change();assert.match(elements.status.textContent,/provisionally interpreted as 19YY/i);

const photoStart=html.indexOf('function sanitizeProfilePhoto('),photoEnd=html.indexOf('\nfunction normalizeState(',photoStart);
assert.ok(photoStart>=0&&photoEnd>photoStart,'Photo persistence helpers not found');
const photoSandbox={URL,document:{createElement(){return {width:0,height:0,getContext(){return {drawImage(){}}},toDataURL(){return 'data:image/jpeg;base64,'+'A'.repeat(1000)}}}}};
const photoApi=vm.runInNewContext(html.slice(photoStart,photoEnd)+'\n({sanitizeProfilePhoto,compressProfilePhotoImage,googleProfilePhotoUrl})',photoSandbox);
const legacyLargePhoto='data:image/jpeg;base64,'+'A'.repeat(250000);
assert.equal(photoApi.sanitizeProfilePhoto(legacyLargePhoto),legacyLargePhoto,'Photos larger than the previous 200k cap must survive a fresh app load');
assert.equal(photoApi.sanitizeProfilePhoto('data:image/jpeg;base64,'+'A'.repeat(650000)),'','Reject unreasonable oversized profile data');
assert.equal(photoApi.sanitizeProfilePhoto('https://example.invalid/avatar.jpg'),'','Untrusted external photo URLs must be rejected');
const trustedGooglePhoto='https://lh3.googleusercontent.com/a/example-profile=s96-c';
assert.equal(photoApi.sanitizeProfilePhoto(trustedGooglePhoto),trustedGooglePhoto);
assert.equal(photoApi.sanitizeProfilePhoto('http://lh3.googleusercontent.com/a/example'),'');
assert.equal(photoApi.sanitizeProfilePhoto('https://lh3.googleusercontent.com.evil.test/a/example'),'');
assert.equal(photoApi.googleProfilePhotoUrl({photoURL:'',providerData:[{providerId:'google.com',photoURL:trustedGooglePhoto}]}),trustedGooglePhoto);
assert.equal(photoApi.googleProfilePhotoUrl({photoURL:'https://example.invalid/avatar.jpg'}),'');
const adoptSandbox={URL,user:{photoURL:trustedGooglePhoto,providerData:[]},state:{profile:{name:'Test Employee'}},persist(){return true;}};
const adoptApi=vm.runInNewContext(html.slice(photoStart,photoEnd)+'\nadoptGoogleProfilePhoto;',adoptSandbox);
assert.equal(adoptApi(),true);
assert.equal(adoptSandbox.state.profile.photo,trustedGooglePhoto);
adoptSandbox.state.profile.photo='data:image/jpeg;base64,bWFudWFsLXBob3Rv';
assert.equal(adoptApi(),false);
const compressed=photoApi.compressProfilePhotoImage({width:1000,height:800});
assert.ok(compressed&&compressed.length<=180000,'Newly selected photos must be safely compressed before save');
assert.ok(html.includes('n.profile.photo=sanitizeProfilePhoto(n.profile.photo)'));
assert.ok(html.includes('compressProfilePhotoImage(im)'));
assert.ok(html.includes('const profileComplete=()=>{const p=state.profile||{};return !profileError(p)&&!profileDobGenderError(p)}'), 'A saved valid profile must not be blocked by a missing Google photo.');
assert.match(html.slice(html.indexOf('async function saveGate(){'), html.indexOf('\nfunction adoptGoogle()')), /profilePhotoError\(p,pendingPhoto\)/, 'New profile creation must continue to require a photo.');
const profileCompletionStart=html.indexOf('function profileDobGenderError(');
const profileCompletionEnd=html.indexOf('\nlet pendingPhoto=',profileCompletionStart);
assert.ok(profileCompletionStart>=0&&profileCompletionEnd>profileCompletionStart, 'Profile completion validation functions must exist.');
const validSavedProfile={name:'Sahan Induwara',nic:'200130202939',dob:'2001-10-28',gender:'Male',phone:'0764700204',employeeId:'73979'};
const completionSandbox={state:{profile:validSavedProfile},user:null,authStateInitialized:false,isValidProfileDateOnly:value=>/^\d{4}-\d{2}-\d{2}$/.test(value)};
const isSavedProfileComplete=vm.runInNewContext(html.slice(profileCompletionStart,profileCompletionEnd)+'\nprofileComplete;',completionSandbox);
assert.equal(isSavedProfileComplete(),true,'Existing valid employee data must open the app even when Google photo is still missing.');
completionSandbox.state.profile={...validSavedProfile,employeeId:''};
assert.equal(isSavedProfileComplete(),false,'A genuinely incomplete employee profile must still require setup.');

assert.ok(html.includes("'email','dob','gender'"));assert.ok(html.includes('Backup profile DOB/Gender fields are invalid'));
for(const id of ['g_nic','g_dob','g_gender','gNicStatus','p_nic','p_dob','p_gender','pNicStatus','gPhotoStatus'])assert.ok(html.includes('id="'+id+'"'));
assert.ok(html.includes('class="profile-gate-card"'));assert.ok(html.includes('profile-gate-submit'));
assert.ok(html.includes("bindProfileNICAutofill('g_nic'"));assert.ok(html.includes("bindProfileNICAutofill('p_nic'"));
assert.ok(html.includes('id="g_dob" type="date" autocomplete="bday" required'));
assert.ok(html.includes('id="g_gender" required'));
assert.ok(html.includes('id="p_dob" type="date" autocomplete="bday" required'));
assert.ok(html.includes('id="p_gender" required'));
assert.equal(/fetch\s*\(|XMLHttpRequest/.test(html.slice(start,end)),false);

const waitStart=html.indexOf('function shouldWaitForProfileAuth(');
const waitEnd=html.indexOf('let profileStartupAuthWait',waitStart);
assert.ok(waitStart>=0&&waitEnd>waitStart,'Profile auth wait helper must exist');
const shouldWaitForProfileAuth=vm.runInNewContext(html.slice(waitStart,waitEnd)+'\nshouldWaitForProfileAuth');
const config=JSON.stringify({apiKey:'test-key',authDomain:'example.firebaseapp.com',projectId:'test-project',appId:'test-app'});
assert.equal(shouldWaitForProfileAuth(config,false),true,'Wait while Firebase auth is restoring');
assert.equal(shouldWaitForProfileAuth(config,true),false,'Do not wait when auth is already resolved');
assert.equal(shouldWaitForProfileAuth('',false),false,'No config must not block offline startup');
assert.equal(shouldWaitForProfileAuth('{broken',false),false,'Invalid config must use local fallback');

const enforceStart=html.indexOf('function enforceProfile(){');
const enforceEnd=html.indexOf('function fillGate()',enforceStart);
assert.ok(enforceStart>=0&&enforceEnd>enforceStart,'Profile gate enforcement must exist');
let visible=true,fillCalls=0;
const gate={classList:{
 add(name){if(name==='hidden')visible=false;},
 remove(name){if(name==='hidden')visible=true;},
 contains(name){return name==='hidden'?!visible:false;}
}};
const gateContext={document:{getElementById(id){return id==='profileGate'?gate:null;}},profileStartupAuthWait:true,authStateInitialized:false,profileComplete(){return false;},premiumOnboardingActive:false,premiumOnboardingStep:0,fillGate(){fillCalls++;}};
vm.runInNewContext(html.slice(enforceStart,enforceEnd),gateContext);
gateContext.enforceProfile();
assert.equal(visible,false,'Profile gate stays hidden while auth is being restored');
assert.equal(fillCalls,0,'Do not populate profile gate while auth is being restored');
gateContext.profileStartupAuthWait=false;gateContext.authStateInitialized=true;
gateContext.enforceProfile();
assert.equal(visible,true,'Show profile gate once Firebase confirms signed out');
assert.equal(fillCalls,1,'Populate profile after auth resolution');
assert.ok(html.includes('beginProfileStartupAuthWait();window.SalaryProSmartRender?.invalidateAll?.()'),'Startup must start the auth wait before marking views dirty');
assert.match(html.slice(enforceStart,enforceEnd), /if\(profileStartupAuthWait\)/, 'Profile gate must remain hidden for the full auth restoration window.');
const onboardingStart=html.indexOf('function startPremiumOnboarding(){');
const onboardingEnd=html.indexOf('\nfunction onboardingAcceptLegal()',onboardingStart);
assert.ok(onboardingStart>=0&&onboardingEnd>onboardingStart,'Premium onboarding startup source must exist.');
assert.match(html.slice(onboardingStart,onboardingEnd), /if\(profileStartupAuthWait\)return;/, 'Premium onboarding must not force the profile gate open while auth/profile metadata are restoring.');
const releaseStart=html.indexOf('function releaseProfileStartupAuthWait(');
const releaseEnd=html.indexOf('function beginProfileStartupAuthWait()',releaseStart);
assert.ok(releaseStart>=0&&releaseEnd>releaseStart,'Profile auth release source must exist.');
assert.match(html.slice(releaseStart,releaseEnd), /startPremiumOnboarding\(\);/, 'Deferred onboarding must resume after Firebase auth settles.');
assert.match(html, /const photoRefresh=authMod\.reload\(u\)\.then\(\(/, 'Google profile photo refresh must start after auth restoration.');
assert.match(html, /await Promise\.race\(\[\s*photoRefresh,\s*new Promise\(resolve=>setTimeout\(resolve,2200\)\)/, 'Google profile photo refresh must have a bounded startup wait.');
assert.match(html, /if\(appReady\)adoptGoogle\(\)/, 'A photo arriving after startup must re-evaluate and close the profile gate.');
assert.match(html, /authStateInitialized&&googleProfilePhotoUrl\(user\)/, 'A delayed validated Google photo may satisfy the photo requirement after auth is confirmed.');

assert.ok(html.includes("releaseProfileStartupAuthWait(u?'signed-in':'signed-out')"),'Auth callback must release startup gate');
assert.ok(html.includes('auth-timeout-offline-fallback'),'Timeout must preserve offline fallback');
assert.ok(html.includes('firebase-unavailable-offline-fallback'),'Firebase failure must preserve offline fallback');

console.log('NIC, required profile fields, photo persistence and auth-startup gate tests passed.');
