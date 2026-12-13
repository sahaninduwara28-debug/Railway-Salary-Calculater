'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','www','index.html'),'utf8');
const start=html.indexOf('function isProfileGregorianLeapYear('),end=html.indexOf('\nfunction profileError(',start);
assert.ok(start>=0&&end>start,'NIC decoder block not found');
const elements={},mk=(value='')=>({value,dataset:{},textContent:'',className:'',listeners:{},addEventListener(k,fn){this.listeners[k]=fn}});
const api=vm.runInNewContext(html.slice(start,end)+'\n({decodeProfileNIC,bindProfileNICAutofill,profileDobGenderError})',{document:{getElementById:id=>elements[id]||null}});
const p0=html.indexOf('function profileError('),p1=html.indexOf('\n',p0),profileError=vm.runInNewContext(html.slice(p0,p1)+'\nprofileError');
function ok(n,d,g){const r=api.decodeProfileNIC(n);assert.equal(r.ok,true,n);assert.equal(r.dob,d,n);assert.equal(r.gender,g,n);return r}
function no(n){assert.equal(api.decodeProfileNIC(n).ok,false,String(n))}
ok('200130202939','2001-10-28','Male');ok('200176002220','2001-09-16','Female');ok('200006000010','2000-02-29','Male');ok('200056000010','2000-02-29','Female');ok('200136600000','2001-12-31','Male');
for(const s of ['V','Q','X'])assert.equal(ok('850140010'+s,'1985-01-14','Male').yearNeedsConfirmation,true);
for(const n of ['200106000010','200100000000','200136700000','200150000000','200186700000','209901000000','20013020293','123456789Z','12345678V','850 40010V','850140010V '])no(n);
for(const n of ['850140010V','850140010Q','850140010X','200130202939'])assert.equal(profileError({name:'Test User',nic:n,phone:'0712345678',employeeId:'EMP-1'}),'');
assert.notEqual(profileError({name:'Test User',nic:'850 40010V',phone:'0712345678',employeeId:'EMP-1'}),'');
assert.equal(api.profileDobGenderError({}),'');assert.equal(api.profileDobGenderError({dob:'2000-02-29',gender:'Male'}),'');
assert.notEqual(api.profileDobGenderError({dob:'2000-02-29'}),'');assert.notEqual(api.profileDobGenderError({gender:'Female'}),'');
assert.notEqual(api.profileDobGenderError({dob:'2001-02-29',gender:'Male'}),'');
assert.notEqual(api.profileDobGenderError({dob:String(new Date().getFullYear()+1)+'-01-01',gender:'Female'}),'');
elements.nic=mk();elements.dob=mk();elements.gender=mk();elements.status=mk();api.bindProfileNICAutofill('nic','dob','gender','status');
elements.nic.value='200130202939';elements.nic.listeners.input();assert.equal(elements.dob.value,'2001-10-28');assert.equal(elements.gender.value,'Male');
assert.match(elements.status.textContent,/detected offline/i);elements.nic.value='850140010Q';elements.nic.listeners.change();
assert.match(elements.status.textContent,/provisionally interpreted as 19YY/i);
assert.ok(html.includes("'email','dob','gender'"));assert.ok(html.includes('Backup profile DOB/Gender fields are invalid'));
for(const id of ['g_nic','g_dob','g_gender','gNicStatus','p_nic','p_dob','p_gender','pNicStatus'])assert.ok(html.includes('id="'+id+'"'));
assert.ok(html.includes("bindProfileNICAutofill('g_nic'"));assert.ok(html.includes("bindProfileNICAutofill('p_nic'"));
assert.equal(/fetch\s*\(|XMLHttpRequest/.test(html.slice(start,end)),false);
console.log('Offline NIC profile autofill regression tests passed.');
