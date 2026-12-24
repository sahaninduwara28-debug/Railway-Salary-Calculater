const PUB = { kty:"EC", crv:"P-256", x:"6d_2tjJ4z7PxtEQ7D4m_hHcMKCJefAFaXZXTvv2YE-0", y:"wjveiX1gbtuSE5X0C-dhLoTfmzjg6bAbSyeV6XQZ3CA", ext:true, key_ops:["verify"] };
const ACCESS_TTL = 900, SESSION_TTL = 2592000, OFFLINE_TTL = 259200, INVITE_TTL = 172800, CLOCK_SKEW = 300;
let privateKeyPromise;

const headers = {
  "Content-Type":"application/json; charset=utf-8",
  "Cache-Control":"no-store, max-age=0",
  "Pragma":"no-cache",
  "X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer"
};
function reply(data, status=200) {
  return new Response(JSON.stringify(data), {status, headers});
}
function error(message, status=400, code="REQUEST_FAILED") {
  return reply({ok:false,error:{code,message}},status);
}
function now() { return Math.floor(Date.now()/1000); }
function b64url(bytes) {
  let s="";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}
function unb64url(value) {
  if (typeof value!=="string" || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("bad base64url");
  const s=atob(value.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-value.length%4)%4));
  return Uint8Array.from(s,c=>c.charCodeAt(0));
}
function unb64(value) {
  const s=atob(value);
  return Uint8Array.from(s,c=>c.charCodeAt(0));
}
const enc = s => new TextEncoder().encode(s);
const uuid = () => crypto.randomUUID();
function token(n=32) { return b64url(crypto.getRandomValues(new Uint8Array(n))); }
async function sha(bytes) { return new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)); }
async function shaText(value) { return b64url(await sha(enc(value))); }
async function shaHex(value) { return Array.from(await sha(enc(value))).map(x=>x.toString(16).padStart(2,"0")).join(""); }
function safeEqual(a,b) {
  if(typeof a!=="string" || typeof b!=="string") return false;
  let d=a.length^b.length;
  for(let i=0;i<Math.max(a.length,b.length);i++) d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);
  return d===0;
}
async function bodyJson(req, max=16384) {
  const n=Number(req.headers.get("content-length")||0);
  if(n>max) throw new Error("Request body too large");
  const raw=await req.text();
  if(enc(raw).length>max) throw new Error("Request body too large");
  if(!raw) return {};
  const v=JSON.parse(raw);
  if(!v || typeof v!=="object" || Array.isArray(v)) throw new Error("JSON object expected");
  return v;
}
function validUser(v) { return typeof v==="string" && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(v.trim().toLowerCase()); }
function validJwk(k) {
  return !!k && k.kty==="EC" && k.crv==="P-256" &&
    typeof k.x==="string" && /^[A-Za-z0-9_-]{43}$/.test(k.x) &&
    typeof k.y==="string" && /^[A-Za-z0-9_-]{43}$/.test(k.y) && !("d" in k);
}
async function thumbprint(k) {
  return shaText(JSON.stringify({crv:"P-256",kty:"EC",x:k.x,y:k.y}));
}
async function importDeviceKey(jwk) {
  return crypto.subtle.importKey("jwk",{kty:"EC",crv:"P-256",x:jwk.x,y:jwk.y,ext:true},
    {name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
}
async function verifyDevice(jwk,signature,message) {
  try {
    const sig=unb64url(signature);
    if(sig.length!==64) return false;
    return await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},
      await importDeviceKey(jwk),sig,enc(message));
  } catch { return false; }
}
async function signingKey(env) {
  if(!privateKeyPromise) privateKeyPromise=crypto.subtle.importKey("pkcs8",
    unb64(env.JWT_PRIVATE_KEY_PKCS8_B64),{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  return privateKeyPromise;
}
async function signJwt(payload,env) {
  const h=b64url(enc(JSON.stringify({alg:"ES256",typ:"JWT"})));
  const p=b64url(enc(JSON.stringify(payload)));
  const input=h+"."+p;
  const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},await signingKey(env),enc(input));
  return input+"."+b64url(new Uint8Array(sig));
}
async function verifyJwt(value) {
  try {
    if(typeof value!=="string" || value.length>8192) return null;
    const p=value.split(".");
    if(p.length!==3) return null;
    const h=JSON.parse(new TextDecoder().decode(unb64url(p[0])));
    const claims=JSON.parse(new TextDecoder().decode(unb64url(p[1])));
    if(h.alg!=="ES256" || h.typ!=="JWT" || !claims.exp || claims.exp<=now()) return null;
    const key=await crypto.subtle.importKey("jwk",PUB,{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
    const ok=await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,unb64url(p[2]),enc(p[0]+"."+p[1]));
    return ok?claims:null;
  } catch { return null; }
}
async function issue(env,user,device,sid) {
  const t=now();
  const common={iss:"s14-access-control",aud:"s14-android",sub:user.id,uid:user.id,did:device.id,
    org:user.org_id,role:user.role,sid,tv:Number(user.token_version),dv:Number(device.token_version),
    ov:Number(user.org_token_version||1),iat:t};
  return {
    accessToken:await signJwt({...common,typ:"access",exp:t+ACCESS_TTL},env),
    accessTokenExpiresAt:t+ACCESS_TTL,
    offlineLease:await signJwt({...common,typ:"offline_lease",leaseId:uuid(),exp:t+OFFLINE_TTL},env),
    offlineLeaseExpiresAt:t+OFFLINE_TTL
  };
}
async function audit(db,org,actor,action,type,id,details={}) {
  await db.prepare("INSERT INTO audit_logs (id,org_id,actor_user_id,action,subject_type,subject_id,details_json,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(uuid(),org,actor||null,action,type,id||null,JSON.stringify(details),now()).run();
}
async function limit(db,key,max,seconds) {
  const t=now();
  const r=await db.prepare("INSERT INTO rate_limits (rate_key,window_started_at,hit_count) VALUES (?,?,1) ON CONFLICT(rate_key) DO UPDATE SET window_started_at=CASE WHEN rate_limits.window_started_at+?<=excluded.window_started_at THEN excluded.window_started_at ELSE rate_limits.window_started_at END, hit_count=CASE WHEN rate_limits.window_started_at+?<=excluded.window_started_at THEN 1 ELSE rate_limits.hit_count+1 END RETURNING hit_count")
    .bind(key,t,seconds,seconds).first();
  return Number(r?.hit_count||0)<=max;
}
function ip(req) { return req.headers.get("CF-Connecting-IP")||"unknown"; }
async function authenticate(req,env) {
  const auth=req.headers.get("Authorization")||"";
  const m=auth.match(/^Bearer ([A-Za-z0-9._-]+)$/);
  if(!m) return {response:error("Authentication required",401,"AUTH_REQUIRED")};
  const c=await verifyJwt(m[1]);
  if(!c || c.typ!=="access" || c.iss!=="s14-access-control" || c.aud!=="s14-android" || !c.sid || !c.did || !c.uid)
    return {response:error("Invalid or expired access token",401,"INVALID_TOKEN")};
  const row=await env.DB.prepare("SELECT u.id uid,u.org_id,u.username,u.display_name,u.role user_role,u.status user_status,u.token_version user_tv,d.id device_id,d.label device_label,d.status device_status,d.token_version device_tv,d.public_jwk,s.id session_id,o.status org_status,o.token_version org_tv FROM sessions s JOIN users u ON u.id=s.user_id JOIN devices d ON d.id=s.device_id JOIN organizations o ON o.id=s.org_id WHERE s.id=? AND s.user_id=? AND s.device_id=? AND s.revoked_at IS NULL AND s.expires_at>? LIMIT 1")
    .bind(c.sid,c.uid,c.did,now()).first();
  if(!row || row.user_status!=="ACTIVE" || row.device_status!=="APPROVED" || row.org_status!=="ACTIVE" ||
    Number(row.user_tv)!==Number(c.tv) || Number(row.device_tv)!==Number(c.dv) ||
    Number(row.org_tv)!==Number(c.ov) || row.user_role!==c.role)
    return {response:error("Account or device is not authorized",403,"ACCESS_REVOKED")};
  const ts=Number(req.headers.get("X-S14-Timestamp")||0);
  const nonce=req.headers.get("X-S14-Nonce")||"";
  const signature=req.headers.get("X-S14-Signature")||"";
  if(!Number.isSafeInteger(ts) || Math.abs(now()-ts)>CLOCK_SKEW || nonce.length<20 || nonce.length>128 || !/^[A-Za-z0-9_-]+$/.test(nonce))
    return {response:error("Request proof missing or expired",401,"INVALID_PROOF")};
  const b=new Uint8Array(await req.clone().arrayBuffer());
  if(b.length>16384) return {response:error("Request body too large",413,"BODY_TOO_LARGE")};
  const url=new URL(req.url);
  const canonical=["S14-REQ-V1",String(ts),nonce,req.method.toUpperCase(),url.pathname+url.search,b64url(await sha(b))].join("\n");
  let jwk;
  try { jwk=JSON.parse(row.public_jwk); } catch { return {response:error("Invalid device key",403,"INVALID_DEVICE_KEY")}; }
  if(!await verifyDevice(jwk,signature,canonical)) return {response:error("Invalid device signature",401,"INVALID_PROOF")};
  try {
    await env.DB.prepare("INSERT INTO request_nonces(device_id,nonce,expires_at) VALUES(?,?,?)").bind(row.device_id,nonce,now()+900).run();
  } catch { return {response:error("Request proof already used",409,"REPLAY_DETECTED")}; }
  await env.DB.prepare("UPDATE devices SET last_seen_at=? WHERE id=?").bind(now(),row.device_id).run();
  return {actor:{id:row.uid,orgId:row.org_id,username:row.username,displayName:row.display_name,role:row.user_role,deviceId:row.device_id,sessionId:row.session_id}};
}
async function bootstrap(req,env) {
  if(!await limit(env.DB,"bootstrap:"+ip(req),5,3600)) return error("Too many bootstrap attempts",429,"RATE_LIMITED");
  const b=await bodyJson(req);
  if(!env.BOOTSTRAP_SECRET || !safeEqual(b.bootstrapSecret,env.BOOTSTRAP_SECRET)) return error("Bootstrap authorization invalid",403,"BOOTSTRAP_DENIED");
  const exists=await env.DB.prepare("SELECT singleton FROM bootstrap_state WHERE singleton=1").first();
  if(exists) return error("S14 organization already initialized",409,"BOOTSTRAP_ALREADY_USED");
  const name=typeof b.organizationName==="string"?b.organizationName.trim():"";
  const username=typeof b.username==="string"?b.username.trim().toLowerCase():"";
  const display=typeof b.displayName==="string"?b.displayName.trim():"";
  if(name.length<2||name.length>100||!validUser(username)||display.length<2||display.length>100||!validJwk(b.publicJwk))
    return error("Organization, Admin profile or device key invalid",400,"INVALID_BOOTSTRAP");
  const t=now(),org=uuid(),uid=uuid(),did=uuid(),sid=uuid(),thumb=await thumbprint(b.publicJwk),expiry=t+SESSION_TTL;
  const user={id:uid,org_id:org,role:"master_admin",token_version:1,org_token_version:1};
  const device={id:did,token_version:1};
  const tokens=await issue(env,user,device,sid);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO organizations(id,name,status,token_version,created_at) VALUES(?,?,'ACTIVE',1,?)").bind(org,name,t),
      env.DB.prepare("INSERT INTO users(id,org_id,username,display_name,role,status,token_version,created_at,updated_at) VALUES(?,?,?,?,'master_admin','ACTIVE',1,?,?)").bind(uid,org,username,display,t,t),
      env.DB.prepare("INSERT INTO devices(id,org_id,user_id,label,platform,public_jwk,key_thumbprint,status,token_version,created_at,approved_at,last_seen_at) VALUES(?,?,?,?,?,?,?,'APPROVED',1,?,?,?)").bind(did,org,uid,(b.deviceLabel||"Master Admin phone").slice(0,80),"android",JSON.stringify(b.publicJwk),thumb,t,t,t),
      env.DB.prepare("INSERT INTO sessions(id,org_id,user_id,device_id,issued_at,expires_at) VALUES(?,?,?,?,?,?)").bind(sid,org,uid,did,t,expiry),
      env.DB.prepare("INSERT INTO bootstrap_state(singleton,org_id,completed_at) VALUES(1,?,?)").bind(org,t)
    ]);
  } catch { return error("Bootstrap could not be completed; it may already have been claimed",409,"BOOTSTRAP_CONFLICT"); }
  await audit(env.DB,org,uid,"MASTER_ADMIN_BOOTSTRAPPED","organization",org,{deviceId:did});
  return reply({ok:true,organization:{id:org,name},user:{id:uid,username,displayName:display,role:"master_admin"},deviceId:did,...tokens},201);
}
async function claimInvite(req,env) {
  if(!await limit(env.DB,"invite:"+ip(req),12,3600)) return error("Too many activation attempts",429,"RATE_LIMITED");
  const b=await bodyJson(req);
  if(typeof b.activationToken!=="string" || b.activationToken.length<30 || b.activationToken.length>128 || !validJwk(b.publicJwk))
    return error("Activation code or device key invalid",400,"INVALID_INVITATION");
  const hash=await shaHex(b.activationToken),t=now();
  const i=await env.DB.prepare("SELECT i.id,i.org_id,i.user_id,i.expires_at,i.claimed_at,u.username,u.display_name,u.role,u.status FROM invitations i JOIN users u ON u.id=i.user_id WHERE i.token_hash=? LIMIT 1").bind(hash).first();
  if(!i || i.claimed_at || i.expires_at<=t || !["INVITED","ACTIVE"].includes(i.status)) return error("Activation code invalid, expired or already used",403,"INVITATION_INVALID");
  const did=uuid(),thumb=await thumbprint(b.publicJwk);
  const claim=await env.DB.prepare("UPDATE invitations SET claimed_at=?,claimed_device_id=? WHERE id=? AND claimed_at IS NULL AND expires_at>?").bind(t,did,i.id,t).run();
  if(claim.meta?.changes!==1) return error("Activation code already used",409,"INVITATION_USED");
  try {
    await env.DB.prepare("INSERT INTO devices(id,org_id,user_id,label,platform,public_jwk,key_thumbprint,status,token_version,created_at) VALUES(?,?,?,?,?,?,?,'PENDING',1,?)").bind(did,i.org_id,i.user_id,String(b.deviceLabel||"Android device").slice(0,80),String(b.platform||"android").slice(0,30),JSON.stringify(b.publicJwk),thumb,t).run();
  } catch {
    await env.DB.prepare("UPDATE invitations SET claimed_at=NULL,claimed_device_id=NULL WHERE id=? AND claimed_device_id=?").bind(i.id,did).run();
    return error("Device key already registered or could not be saved",409,"DEVICE_CONFLICT");
  }
  return reply({ok:true,status:"PENDING_APPROVAL",deviceId:did,username:i.username,displayName:i.display_name,role:i.role},202);
}
async function challenge(req,env) {
  const b=await bodyJson(req);
  if(typeof b.deviceId!=="string") return error("Device ID required",400,"DEVICE_REQUIRED");
  if(!await limit(env.DB,"challenge-ip:"+ip(req),20,3600)||!await limit(env.DB,"challenge-device:"+b.deviceId,12,3600))
    return error("Too many login attempts",429,"RATE_LIMITED");
  const d=await env.DB.prepare("SELECT d.id,d.status ds,u.status us,o.status os FROM devices d JOIN users u ON u.id=d.user_id JOIN organizations o ON o.id=d.org_id WHERE d.id=?").bind(b.deviceId).first();
  if(!d || d.ds!=="APPROVED" || d.us!=="ACTIVE" || d.os!=="ACTIVE") return error("Device not approved",403,"DEVICE_NOT_AUTHORIZED");
  const id=uuid(),nonce=token(),t=now(),exp=t+300;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE expires_at<?").bind(t),
    env.DB.prepare("INSERT INTO challenges(id,device_id,nonce,expires_at,created_at) VALUES(?,?,?,?,?)").bind(id,b.deviceId,nonce,exp,t)
  ]);
  return reply({ok:true,challengeId:id,challenge:nonce,expiresAt:exp});
}
async function createSession(req,env) {
  const b=await bodyJson(req);
  if(typeof b.deviceId!=="string"||typeof b.challengeId!=="string"||typeof b.signature!=="string") return error("Challenge proof incomplete",400,"INVALID_CHALLENGE_PROOF");
  const t=now();
  const r=await env.DB.prepare("SELECT c.id cid,c.nonce,c.expires_at,c.consumed_at,d.id did,d.org_id,d.user_id,d.public_jwk,d.status ds,d.token_version dv,u.username,u.display_name,u.role,u.status us,u.token_version uv,o.token_version ov,o.status os FROM challenges c JOIN devices d ON d.id=c.device_id JOIN users u ON u.id=d.user_id JOIN organizations o ON o.id=d.org_id WHERE c.id=? AND c.device_id=?").bind(b.challengeId,b.deviceId).first();
  if(!r||r.consumed_at||r.expires_at<=t||r.ds!=="APPROVED"||r.us!=="ACTIVE"||r.os!=="ACTIVE") return error("Login challenge invalid or device not authorized",403,"DEVICE_NOT_AUTHORIZED");
  if(!await verifyDevice(JSON.parse(r.public_jwk),b.signature,["S14-AUTH-V1",r.nonce,r.did,r.cid].join("\n"))) return error("Device key proof invalid",401,"INVALID_DEVICE_SIGNATURE");
  const used=await env.DB.prepare("UPDATE challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>?").bind(t,r.cid,t).run();
  if(used.meta?.changes!==1) return error("Challenge already used",409,"CHALLENGE_REPLAYED");
  const sid=uuid(),exp=t+SESSION_TTL;
  await env.DB.prepare("INSERT INTO sessions(id,org_id,user_id,device_id,issued_at,expires_at) VALUES(?,?,?,?,?,?)").bind(sid,r.org_id,r.did===r.device_id?r.user_id:r.user_id,r.did,t,exp).run();
  const tokens=await issue(env,{id:r.user_id,org_id:r.org_id,role:r.role,token_version:r.uv,org_token_version:r.ov},{id:r.did,token_version:r.dv},sid);
  await env.DB.prepare("UPDATE devices SET last_seen_at=? WHERE id=?").bind(t,r.did).run();
  return reply({ok:true,user:{id:r.user_id,username:r.username,displayName:r.display_name,role:r.role},deviceId:r.did,...tokens});
}
async function admin(req,env,a,path) {
  if(!["master_admin","supervisor"].includes(a.role)) return error("Admin permission required",403,"INSUFFICIENT_ROLE");
  if(path==="/v1/admin/users"&&req.method==="GET") {
    const rows=await env.DB.prepare("SELECT id,username,display_name,role,status,created_at,updated_at FROM users WHERE org_id=? ORDER BY created_at DESC").bind(a.orgId).all();
    return reply({ok:true,users:rows.results||[]});
  }
  if(path==="/v1/admin/devices"&&req.method==="GET") {
    const rows=await env.DB.prepare("SELECT d.id,d.user_id,d.label,d.platform,d.status,d.created_at,d.approved_at,d.last_seen_at,u.username,u.display_name,u.role FROM devices d JOIN users u ON u.id=d.user_id WHERE d.org_id=? ORDER BY CASE d.status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,d.created_at DESC").bind(a.orgId).all();
    return reply({ok:true,devices:rows.results||[]});
  }
  if(path==="/v1/admin/audit"&&req.method==="GET") {
    const rows=await env.DB.prepare("SELECT id,actor_user_id,action,subject_type,subject_id,details_json,created_at FROM audit_logs WHERE org_id=? ORDER BY created_at DESC LIMIT 200").bind(a.orgId).all();
    return reply({ok:true,audit:rows.results||[]});
  }
  if(path==="/v1/admin/invitations"&&req.method==="POST") {
    const b=await bodyJson(req),role=b.role;
    if(!["supervisor","technician"].includes(role)) return error("Only Supervisor or Technician roles can be invited",400,"INVALID_ROLE");
    if(a.role==="supervisor"&&role!=="technician") return error("Supervisors may invite Technicians only",403,"INSUFFICIENT_ROLE");
    let userId=b.userId,user;
    if(!userId) {
      if(!validUser(b.username)||typeof b.displayName!=="string"||b.displayName.trim().length<2||b.displayName.trim().length>100) return error("User profile invalid",400,"INVALID_USER");
      userId=uuid();user={id:userId,username:b.username.trim().toLowerCase(),display_name:b.displayName.trim(),role};
    } else {
      user=await env.DB.prepare("SELECT id,username,display_name,role,status FROM users WHERE id=? AND org_id=?").bind(userId,a.orgId).first();
      if(!user||user.status!=="ACTIVE") return error("Active user not found",404,"USER_NOT_FOUND");
      if(a.role==="supervisor"&&user.role!=="technician") return error("Supervisors may manage Technicians only",403,"INSUFFICIENT_ROLE");
    }
    const id=uuid(),activationToken=token(),t=now(),exp=t+INVITE_TTL,hash=await shaHex(activationToken);
    try {
      const batch=[];
      if(!b.userId) batch.push(env.DB.prepare("INSERT INTO users(id,org_id,username,display_name,role,status,token_version,created_at,updated_at) VALUES(?,?,?,?,?,'INVITED',1,?,?)").bind(userId,a.orgId,user.username,user.display_name,role,t,t));
      batch.push(env.DB.prepare("INSERT INTO invitations(id,org_id,user_id,token_hash,expires_at,created_by,created_at) VALUES(?,?,?,?,?,?,?)").bind(id,a.orgId,userId,hash,exp,a.id,t));
      await env.DB.batch(batch);
    } catch { return error("Could not create invitation; username may already exist",409,"INVITATION_CONFLICT"); }
    await audit(env.DB,a.orgId,a.id,"INVITATION_CREATED","user",userId,{role,id});
    return reply({ok:true,user:{id:userId,username:user.username,displayName:user.display_name,role:user.role},invitation:{id,activationToken,expiresAt:exp}},201);
  }
  let m=path.match(/^\/v1\/admin\/devices\/([0-9a-f-]{36})\/(approve|revoke)$/i);
  if(m&&req.method==="POST") {
    const did=m[1],action=m[2];
    const d=await env.DB.prepare("SELECT d.id,d.user_id,d.status ds,u.role,u.status us,u.username FROM devices d JOIN users u ON u.id=d.user_id WHERE d.id=? AND d.org_id=?").bind(did,a.orgId).first();
    if(!d) return error("Device not found",404,"DEVICE_NOT_FOUND");
    if(a.role==="supervisor"&&d.role!=="technician") return error("Supervisors may manage Technician devices only",403,"INSUFFICIENT_ROLE");
    const t=now();
    if(action==="approve") {
      if(d.ds!=="PENDING"||!["INVITED","ACTIVE"].includes(d.us)) return error("Device is not pending",409,"DEVICE_STATE");
      await env.DB.batch([
        env.DB.prepare("UPDATE devices SET status='APPROVED',approved_at=?,token_version=token_version+1 WHERE id=? AND status='PENDING'").bind(t,did),
        env.DB.prepare("UPDATE users SET status='ACTIVE',updated_at=? WHERE id=? AND status='INVITED'").bind(t,d.user_id)
      ]);
      await audit(env.DB,a.orgId,a.id,"DEVICE_APPROVED","device",did,{userId:d.user_id});
      return reply({ok:true,status:"APPROVED",deviceId:did});
    }
    if(d.ds==="REVOKED") return error("Device already revoked",409,"DEVICE_STATE");
    if(d.role==="master_admin") {
      const n=await env.DB.prepare("SELECT COUNT(*) n FROM devices d JOIN users u ON u.id=d.user_id WHERE u.role='master_admin' AND u.status='ACTIVE' AND d.status='APPROVED' AND d.id<>?").bind(did).first();
      if(!n||n.n<1) return error("Cannot revoke the last Master Admin device",409,"LAST_ADMIN_DEVICE");
    }
    await env.DB.batch([
      env.DB.prepare("UPDATE devices SET status='REVOKED',token_version=token_version+1 WHERE id=?").bind(did),
      env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE device_id=? AND revoked_at IS NULL").bind(t,did)
    ]);
    await audit(env.DB,a.orgId,a.id,"DEVICE_REVOKED","device",did,{userId:d.user_id});
    return reply({ok:true,status:"REVOKED",deviceId:did});
  }
  m=path.match(/^\/v1\/admin\/users\/([0-9a-f-]{36})\/(disable|role)$/i);
  if(m&&req.method==="POST") {
    const uid=m[1],action=m[2];
    const u=await env.DB.prepare("SELECT id,username,role,status FROM users WHERE id=? AND org_id=?").bind(uid,a.orgId).first();
    if(!u||u.status==="DISABLED") return error("Active user not found",404,"USER_NOT_FOUND");
    if(u.role==="master_admin"||uid===a.id) return error("Protected account",409,"PROTECTED_ACCOUNT");
    if(a.role==="supervisor"&&u.role!=="technician") return error("Supervisors may manage Technicians only",403,"INSUFFICIENT_ROLE");
    const t=now();
    if(action==="disable") {
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET status='DISABLED',token_version=token_version+1,updated_at=?,disabled_at=? WHERE id=?").bind(t,t,uid),
        env.DB.prepare("UPDATE devices SET token_version=token_version+1 WHERE user_id=?").bind(uid),
        env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(t,uid)
      ]);
      await audit(env.DB,a.orgId,a.id,"USER_DISABLED","user",uid,{username:u.username,role:u.role});
      return reply({ok:true,userId:uid,status:"DISABLED"});
    }
    if(a.role!=="master_admin") return error("Only Master Admin can change roles",403,"INSUFFICIENT_ROLE");
    const b=await bodyJson(req);
    if(!["supervisor","technician"].includes(b.role)) return error("Invalid role",400,"INVALID_ROLE");
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET role=?,token_version=token_version+1,updated_at=? WHERE id=?").bind(b.role,t,uid),
      env.DB.prepare("UPDATE devices SET token_version=token_version+1 WHERE user_id=?").bind(uid),
      env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(t,uid)
    ]);
    await audit(env.DB,a.orgId,a.id,"USER_ROLE_CHANGED","user",uid,{previousRole:u.role,newRole:b.role});
    return reply({ok:true,userId:uid,role:b.role,sessionsRevoked:true});
  }
  return error("Admin endpoint not found",404,"NOT_FOUND");
}
async function handle(req,env) {
  if(new URL(req.url).protocol!=="https:") return error("HTTPS required",400,"HTTPS_REQUIRED");
  const url=new URL(req.url),path=url.pathname.replace(/\/+$/,"")||"/";
  if(req.method==="GET"&&path==="/health") {
    const r=await env.DB.prepare("SELECT 1 ok").first();
    return reply({ok:r?.ok===1,service:"s14-access-control",region:"APAC"});
  }
  if(req.method==="GET"&&path==="/v1/bootstrap/status") {
    const r=await env.DB.prepare("SELECT completed_at FROM bootstrap_state WHERE singleton=1").first();
    return reply({ok:true,initialized:!!r,status:r?"INITIALIZED":"WAITING_FOR_MASTER_ADMIN"});
  }
  if(req.method==="POST"&&path==="/v1/bootstrap/claim") return bootstrap(req,env);
  if(req.method==="POST"&&path==="/v1/invitations/claim") return claimInvite(req,env);
  if(req.method==="POST"&&path==="/v1/auth/challenge") return challenge(req,env);
  if(req.method==="POST"&&path==="/v1/auth/session") return createSession(req,env);
  if(!path.startsWith("/v1/")) return error("Not found",404,"NOT_FOUND");
  const auth=await authenticate(req,env);
  if(auth.response) return auth.response;
  const a=auth.actor;
  if(req.method==="GET"&&path==="/v1/me") return reply({ok:true,user:{id:a.id,username:a.username,displayName:a.displayName,role:a.role},device:{id:a.deviceId},organizationId:a.orgId});
  if(req.method==="POST"&&path==="/v1/auth/logout") {
    await env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL").bind(now(),a.sessionId).run();
    return reply({ok:true,loggedOut:true});
  }
  if(path.startsWith("/v1/admin/")) return admin(req,env,a,path);
  return error("Not found",404,"NOT_FOUND");
}
export default {
  async fetch(request,env) {
    try { return await handle(request,env); }
    catch(e) {
      return error("Request could not be completed",500,"INTERNAL_ERROR");
    }
  }
};