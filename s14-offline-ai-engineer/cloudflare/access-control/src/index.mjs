import { deleteEncryptedObject, downloadEncryptedObject, isSupabaseStorageConfigured, uploadEncryptedObject } from "./supabase-storage.mjs";

const PUB = { kty:"EC", crv:"P-256", x:"dn1YuaBPA8n-R_GKMZjHLoIqD-xMeDo3mw0ATbo87ys", y:"1zw3-RvNy86YyzBDSj95aniC0sTvbeQjriU2JUygjiw", ext:true, key_ops:["verify"] };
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
async function jwtSigningKeyMatchesPublic(env) {
  try {
    const challenge=enc("S14-JWT-KEY-PAIR-CHECK-V1");
    const signature=new Uint8Array(await crypto.subtle.sign(
      {name:"ECDSA",hash:"SHA-256"},await signingKey(env),challenge));
    const key=await importDeviceKey(PUB);
    return await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,signature,challenge);
  } catch {
    return false;
  }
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
  // Production D1 may have the older INTEGER PRIMARY KEY layout, while a
  // fresh install uses the newer TEXT UUID layout. Match the deployed schema.
  const columns=await db.prepare("PRAGMA table_info(audit_logs)").all();
  const idColumn=columns.results?.find(column=>column.name==="id");
  const idType=String(idColumn?.type||"TEXT").toUpperCase();
  if(idType.includes("INT")) {
    await db.prepare("INSERT INTO audit_logs (org_id,actor_user_id,action,subject_type,subject_id,details_json,created_at) VALUES (?,?,?,?,?,?,?)")
      .bind(org,actor||null,action,type,id||null,JSON.stringify(details),now()).run();
  } else {
    await db.prepare("INSERT INTO audit_logs (id,org_id,actor_user_id,action,subject_type,subject_id,details_json,created_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(uuid(),org,actor||null,action,type,id||null,JSON.stringify(details),now()).run();
  }
}
async function limit(db,key,max,seconds) {
  const t=now();
  const r=await db.prepare("INSERT INTO rate_limits (rate_key,window_started_at,hit_count) VALUES (?,?,1) ON CONFLICT(rate_key) DO UPDATE SET window_started_at=CASE WHEN rate_limits.window_started_at+?<=excluded.window_started_at THEN excluded.window_started_at ELSE rate_limits.window_started_at END, hit_count=CASE WHEN rate_limits.window_started_at+?<=excluded.window_started_at THEN 1 ELSE rate_limits.hit_count+1 END RETURNING hit_count")
    .bind(key,t,seconds,seconds).first();
  return Number(r?.hit_count||0)<=max;
}
function ip(req) { return req.headers.get("CF-Connecting-IP")||"unknown"; }
async function authenticate(req,env,maxBodyBytes=16384) {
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
  if(b.length>maxBodyBytes) return {response:error("Request body too large",413,"BODY_TOO_LARGE")};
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
  if(name.length<2||name.length>100||!validUser(username)||display.length<2||display.length>100||!validJwk(b.publicJwk)||!validJwk(b.encryptionPublicJwk))
    return error("Organization, Admin profile or device signing/encryption key invalid",400,"INVALID_BOOTSTRAP");
  const t=now(),org=uuid(),uid=uuid(),did=uuid(),sid=uuid(),thumb=await thumbprint(b.publicJwk),expiry=t+SESSION_TTL;
  const user={id:uid,org_id:org,role:"master_admin",token_version:1,org_token_version:1};
  const device={id:did,token_version:1};
  const tokens=await issue(env,user,device,sid);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO organizations(id,name,status,token_version,created_at) VALUES(?,?,'ACTIVE',1,?)").bind(org,name,t),
      env.DB.prepare("INSERT INTO users(id,org_id,username,display_name,role,status,token_version,created_at,updated_at) VALUES(?,?,?,?,'master_admin','ACTIVE',1,?,?)").bind(uid,org,username,display,t,t),
      env.DB.prepare("INSERT INTO devices(id,org_id,user_id,label,platform,public_jwk,encryption_public_jwk,key_thumbprint,status,token_version,created_at,approved_at,last_seen_at) VALUES(?,?,?,?,?,?,?,?,'APPROVED',1,?,?,?)").bind(did,org,uid,(b.deviceLabel||"Master Admin phone").slice(0,80),"android",JSON.stringify(b.publicJwk),JSON.stringify(b.encryptionPublicJwk),thumb,t,t,t),
      env.DB.prepare("INSERT INTO sessions(id,org_id,user_id,device_id,issued_at,expires_at) VALUES(?,?,?,?,?,?)").bind(sid,org,uid,did,t,expiry),
      env.DB.prepare("INSERT INTO bootstrap_state(singleton,org_id,completed_at) VALUES(1,?,?)").bind(org,t)
    ]);
  } catch { return error("Bootstrap could not be completed; it may already have been claimed",409,"BOOTSTRAP_CONFLICT"); }
  await audit(env.DB,org,uid,"MASTER_ADMIN_BOOTSTRAPPED","organization",org,{deviceId:did});
  return reply({ok:true,organization:{id:org,name},user:{id:uid,username,displayName:display,role:"master_admin"},deviceId:did,...tokens},201);
}
/**
 * Claim an invitation without violating invitations.claimed_device_id -> devices.id.
 * The referenced PENDING device row must exist before the invitation points at it.
 * If the invitation loses a race, delete the unreferenced pending device row.
 */
export async function claimInvitationDevice(db, input) {
  let inserted;
  try {
    inserted = await db.prepare(
      "INSERT INTO devices(id,org_id,user_id,label,platform,public_jwk,encryption_public_jwk,key_thumbprint,status,token_version,created_at) " +
      "VALUES(?,?,?,?,?,?,?,?,'PENDING',1,?)"
    ).bind(
      input.deviceId,
      input.organizationId,
      input.userId,
      input.deviceLabel,
      input.platform,
      JSON.stringify(input.publicJwk),
      JSON.stringify(input.encryptionPublicJwk),
      input.keyThumbprint,
      input.createdAt
    ).run();
  } catch {
    return { code: "DEVICE_CONFLICT" };
  }
  if (inserted.meta?.changes !== 1) return { code: "DEVICE_CONFLICT" };

  try {
    const claimed = await db.prepare(
      "UPDATE invitations SET claimed_at=?,claimed_device_id=? " +
      "WHERE id=? AND claimed_at IS NULL AND expires_at>?"
    ).bind(input.createdAt,input.deviceId,input.invitationId,input.createdAt).run();

    if (claimed.meta?.changes === 1) return { code: "OK" };

    await db.prepare("DELETE FROM devices WHERE id=? AND status='PENDING'")
      .bind(input.deviceId).run();
    return { code: "INVITATION_USED" };
  } catch (error) {
    // If D1 rejects the claim, leave the invitation reusable and remove the orphan.
    await db.prepare("DELETE FROM devices WHERE id=? AND status='PENDING'")
      .bind(input.deviceId).run().catch(() => {});
    throw error;
  }
}

async function claimInvite(req,env) {
  if(!await limit(env.DB,"invite:"+ip(req),12,3600)) return error("Too many activation attempts",429,"RATE_LIMITED");
  const b=await bodyJson(req);
  if(typeof b.activationToken!=="string" || b.activationToken.length<30 || b.activationToken.length>128 || !validJwk(b.publicJwk)||!validJwk(b.encryptionPublicJwk))
    return error("Activation code or device signing/encryption key invalid",400,"INVALID_INVITATION");
  const hash=await shaHex(b.activationToken),t=now();
  const i=await env.DB.prepare("SELECT i.id,i.org_id,i.user_id,i.expires_at,i.claimed_at,u.username,u.display_name,u.role,u.status FROM invitations i JOIN users u ON u.id=i.user_id WHERE i.token_hash=? LIMIT 1").bind(hash).first();
  if(!i || i.claimed_at || i.expires_at<=t || !["INVITED","ACTIVE"].includes(i.status)) return error("Activation code invalid, expired or already used",403,"INVITATION_INVALID");
  const did=uuid(),thumb=await thumbprint(b.publicJwk);
  const claimResult=await claimInvitationDevice(env.DB,{
    invitationId:i.id,
    deviceId:did,
    organizationId:i.org_id,
    userId:i.user_id,
    deviceLabel:String(b.deviceLabel||"Android device").slice(0,80),
    platform:String(b.platform||"android").slice(0,30),
    publicJwk:b.publicJwk,
    encryptionPublicJwk:b.encryptionPublicJwk,
    keyThumbprint:thumb,
    createdAt:t
  });
  if(claimResult.code==="DEVICE_CONFLICT")
    return error("Device key already registered or could not be saved",409,"DEVICE_CONFLICT");
  if(claimResult.code==="INVITATION_USED")
    return error("Activation code already used or expired",409,"INVITATION_USED");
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
async function recoverMasterAdminChallenge(req,env) {
  if(!await limit(env.DB,"master-recovery:"+ip(req),8,3600)) {
    return error("Too many recovery attempts",429,"RATE_LIMITED");
  }
  const b=await bodyJson(req);
  const username=typeof b.username==="string"?b.username.trim().toLowerCase():"";
  if(!validUser(username)||!validJwk(b.publicJwk)||!validJwk(b.encryptionPublicJwk)) {
    return error("Existing Master Admin device could not be verified",403,"MASTER_DEVICE_NOT_FOUND");
  }

  const signingThumbprint=await thumbprint(b.publicJwk);
  const row=await env.DB.prepare(
    "SELECT d.id device_id,d.encryption_public_jwk,u.id user_id,u.username,u.role,u.status user_status,o.id org_id,o.status org_status " +
    "FROM users u JOIN organizations o ON o.id=u.org_id JOIN devices d ON d.user_id=u.id AND d.org_id=u.org_id " +
    "WHERE u.username=? AND u.role='master_admin' AND u.status='ACTIVE' AND o.status='ACTIVE' " +
    "AND d.status='APPROVED' AND d.key_thumbprint=? LIMIT 1"
  ).bind(username,signingThumbprint).first();

  let encryptionMatches=false;
  if(row?.encryption_public_jwk) {
    try {
      const registered=JSON.parse(row.encryption_public_jwk);
      encryptionMatches=registered.kty==="EC" && registered.crv==="P-256" &&
        registered.x===b.encryptionPublicJwk.x && registered.y===b.encryptionPublicJwk.y;
    } catch { encryptionMatches=false; }
  }
  if(!row || !encryptionMatches) {
    return error("This phone does not possess the registered Master Admin device keys",403,"MASTER_DEVICE_NOT_FOUND");
  }

  const challengeId=uuid(),nonce=token(),t=now(),expiresAt=t+300;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM challenges WHERE expires_at<?").bind(t),
    env.DB.prepare("INSERT INTO challenges(id,device_id,nonce,expires_at,created_at) VALUES(?,?,?,?,?)")
      .bind(challengeId,row.device_id,nonce,expiresAt,t)
  ]);
  return reply({ok:true,username:row.username,deviceId:row.device_id,challengeId,challenge:nonce,expiresAt});
}

async function rebindMasterAdminDevice(req,env) {
  if(!await limit(env.DB,"master-rebind:"+ip(req),4,3600)) {
    return error("Too many Master Admin recovery attempts",429,"RATE_LIMITED");
  }
  const b=await bodyJson(req);
  if(!env.BOOTSTRAP_SECRET || !safeEqual(b.bootstrapSecret,env.BOOTSTRAP_SECRET)) {
    return error("Master Admin recovery code is invalid",403,"MASTER_RECOVERY_DENIED");
  }
  const username=typeof b.username==="string"?b.username.trim().toLowerCase():"";
  if(!validUser(username)||!validJwk(b.publicJwk)||!validJwk(b.encryptionPublicJwk)) {
    return error("Master Admin profile or device keys are invalid",400,"INVALID_MASTER_RECOVERY");
  }
  const owner=await env.DB.prepare(
    "SELECT u.id user_id,u.org_id,u.username,u.status user_status,o.status org_status " +
    "FROM users u JOIN organizations o ON o.id=u.org_id " +
    "JOIN bootstrap_state bs ON bs.org_id=o.id AND bs.singleton=1 " +
    "WHERE u.username=? AND u.role='master_admin' LIMIT 1"
  ).bind(username).first();
  if(!owner || owner.user_status!=="ACTIVE" || owner.org_status!=="ACTIVE") {
    return error("Active Master Admin account not found",404,"MASTER_ADMIN_NOT_FOUND");
  }

  const deviceId=uuid(),challengeId=uuid(),claimId=uuid(),nonce=token(),t=now(),expiresAt=t+300;
  const thumb=await thumbprint(b.publicJwk);
  const label=typeof b.deviceLabel==="string" && b.deviceLabel.trim()
    ? b.deviceLabel.trim().slice(0,80)
    : "S14 Master Admin device";

  let results;
  try {
    results=await env.DB.batch([
      env.DB.prepare(
        "UPDATE bootstrap_state SET recovery_claim_id=? " +
        "WHERE singleton=1 AND org_id=? AND recovery_claim_id IS NULL AND recovery_used_at IS NULL"
      ).bind(claimId,owner.org_id),
      env.DB.prepare(
        "UPDATE devices SET status='REVOKED',token_version=token_version+1 " +
        "WHERE user_id=? AND org_id=? AND status IN('APPROVED','PENDING') " +
        "AND EXISTS(SELECT 1 FROM bootstrap_state WHERE singleton=1 AND org_id=? AND recovery_claim_id=? AND recovery_used_at IS NULL)"
      ).bind(owner.user_id,owner.org_id,owner.org_id,claimId),
      env.DB.prepare(
        "INSERT INTO devices(id,org_id,user_id,label,platform,public_jwk,encryption_public_jwk,key_thumbprint,status,token_version,created_at,approved_at,last_seen_at) " +
        "SELECT ?,?,?,?,?,?,?,?,'APPROVED',1,?,?,? " +
        "WHERE EXISTS(SELECT 1 FROM bootstrap_state WHERE singleton=1 AND org_id=? AND recovery_claim_id=? AND recovery_used_at IS NULL)"
      ).bind(
        deviceId,owner.org_id,owner.user_id,label,"android",
        JSON.stringify(b.publicJwk),JSON.stringify(b.encryptionPublicJwk),thumb,t,t,t,
        owner.org_id,claimId
      ),
      env.DB.prepare(
        "INSERT INTO challenges(id,device_id,nonce,expires_at,created_at) " +
        "SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM devices WHERE id=? AND status='APPROVED') " +
        "AND EXISTS(SELECT 1 FROM bootstrap_state WHERE singleton=1 AND org_id=? AND recovery_claim_id=? AND recovery_used_at IS NULL)"
      ).bind(challengeId,deviceId,nonce,expiresAt,t,deviceId,owner.org_id,claimId),
      env.DB.prepare(
        "UPDATE bootstrap_state SET recovery_used_at=?,recovery_claim_id=NULL " +
        "WHERE singleton=1 AND org_id=? AND recovery_claim_id=? AND recovery_used_at IS NULL " +
        "AND EXISTS(SELECT 1 FROM devices WHERE id=? AND status='APPROVED') " +
        "AND EXISTS(SELECT 1 FROM challenges WHERE id=? AND device_id=?)"
      ).bind(t,owner.org_id,claimId,deviceId,challengeId,deviceId)
    ]);
  } catch {
    return error("Master Admin device could not be re-registered",409,"MASTER_DEVICE_REBIND_FAILED");
  }

  if(results?.[0]?.meta?.changes!==1 ||
     results?.[2]?.meta?.changes!==1 ||
     results?.[3]?.meta?.changes!==1 ||
     results?.[4]?.meta?.changes!==1) {
    return error("Master Admin recovery code has already been used or recovery could not be completed",409,"MASTER_RECOVERY_ALREADY_USED");
  }

  await audit(env.DB,owner.org_id,owner.user_id,"MASTER_ADMIN_DEVICE_REBOUND","device",deviceId,{
    previousDevicesRevoked:true,
    oneTimeRecoveryConsumed:true,
    keyThumbprint:thumb
  });
  return reply({
    ok:true,
    username:owner.username,
    deviceId,
    challengeId,
    challenge:nonce,
    expiresAt,
    previousMasterAdminDevicesRevoked:true,
    oneTimeRecoveryConsumed:true
  },201);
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
  return reply({ok:true,user:{id:r.user_id,username:r.username,displayName:r.display_name,role:r.role},organizationId:r.org_id,deviceId:r.did,...tokens});
}

const MAX_DOCUMENT_CIPHERTEXT = 25 * 1024 * 1024;
const MAX_DOCUMENT_GRANTS = 80;
function isHexSha256(value) {
  return typeof value==="string" && /^[a-f0-9]{64}$/i.test(value);
}
function validDocumentEnvelope(value) {
  try {
    if(!value || typeof value!=="object" ||
       value.algorithm!=="ECDH-P256-HKDF-SHA256-AES256GCM" ||
       !validJwk(value.ephemeralPublicJwk)) return false;
    return unb64url(value.salt).length===32 &&
      unb64url(value.iv).length===12 &&
      unb64url(value.wrappedKey).length===48;
  } catch { return false; }
}
async function docAudit(db,org,documentId,deviceId,actorId,action,details={}) {
  await db.prepare(
    "INSERT INTO document_audit_logs(id,org_id,document_id,device_id,actor_user_id,action,created_at,details_json) VALUES(?,?,?,?,?,?,?,?)"
  ).bind(uuid(),org,documentId,deviceId||null,actorId||null,action,now(),JSON.stringify(details)).run();
}
function canManageDocuments(role) {
  return role==="master_admin" || role==="supervisor";
}
export function isValidDocumentName(value) {
  if(typeof value!=="string") return false;
  const normalized=value.trim();
  return normalized.length>=1 &&
    normalized.length<=160 &&
    !/[\u0000-\u001f\\/]/.test(normalized);
}

export function isDocumentAdminRoute(path) {
  return path === "/v1/admin/document-targets" ||
    path === "/v1/admin/documents" ||
    path.startsWith("/v1/admin/documents/");
}
async function documentAdmin(req,env,a,path) {
  if(!canManageDocuments(a.role)) return error("Document administrator permission required",403,"INSUFFICIENT_ROLE");
  if(path==="/v1/admin/document-targets" && req.method==="GET") {
    const result=await env.DB.prepare(
      "SELECT d.id AS deviceId,d.user_id AS userId,d.label AS deviceLabel,u.username,u.display_name AS displayName,u.role,u.status AS userStatus,d.encryption_public_jwk AS encryptionPublicJwk FROM devices d JOIN users u ON u.id=d.user_id WHERE d.org_id=? AND d.status='APPROVED' AND u.status='ACTIVE' AND d.encryption_public_jwk IS NOT NULL ORDER BY u.username,d.label"
    ).bind(a.orgId).all();
    const devices=(result.results||[]).filter(x=>a.role==="master_admin" || x.role==="technician")
      .map(x=>({...x,encryptionPublicJwk:JSON.parse(x.encryptionPublicJwk)}));
    return reply({ok:true,devices});
  }
  if(path==="/v1/admin/documents" && req.method==="GET") {
    const result=await env.DB.prepare(
      "SELECT d.id,d.name,d.description,d.mime_type AS mimeType,d.plaintext_size AS plaintextSize,d.ciphertext_size AS ciphertextSize,d.ciphertext_sha256 AS ciphertextSha256,d.version,d.status,d.created_at AS createdAt,d.published_at AS publishedAt,COUNT(g.id) AS activeDeviceCount FROM documents d LEFT JOIN document_device_grants g ON g.document_id=d.id AND g.status='ACTIVE' WHERE d.org_id=? GROUP BY d.id ORDER BY d.created_at DESC"
    ).bind(a.orgId).all();
    return reply({ok:true,documents:result.results||[]});
  }
  if(path==="/v1/admin/documents" && req.method==="POST") {
    if(!isSupabaseStorageConfigured(env)) return error("Private document storage is not configured yet",503,"DOCUMENT_STORAGE_NOT_CONFIGURED");
    const b=await bodyJson(req,128*1024);
    const name=typeof b.name==="string"?b.name.trim():"";
    const description=typeof b.description==="string"?b.description.trim():"";
    const mimeType=b.mimeType||"application/pdf";
    const plainSize=Number(b.plaintextSize);
    const cipherSize=Number(b.ciphertextSize);
    const cipherHash=typeof b.ciphertextSha256==="string"?b.ciphertextSha256.toLowerCase():"";
    if(!isValidDocumentName(name) ||
       description.length>1000 || mimeType!=="application/pdf" ||
       !Number.isSafeInteger(plainSize) || plainSize<8 || plainSize>MAX_DOCUMENT_CIPHERTEXT-28 ||
       !Number.isSafeInteger(cipherSize) || cipherSize!==plainSize+28 || cipherSize>MAX_DOCUMENT_CIPHERTEXT ||
       !isHexSha256(cipherHash) || !Array.isArray(b.envelopes) ||
       b.envelopes.length<1 || b.envelopes.length>MAX_DOCUMENT_GRANTS) {
      return error("Document metadata or encrypted package is invalid",400,"INVALID_DOCUMENT");
    }
    const deviceIds=b.envelopes.map(x=>x?.deviceId);
    if(deviceIds.some(x=>typeof x!=="string" || !/^[0-9a-f-]{36}$/i.test(x)) ||
       new Set(deviceIds).size!==deviceIds.length ||
       b.envelopes.some(x=>!validDocumentEnvelope(x?.envelope))) {
      return error("A device key envelope is invalid or duplicated",400,"INVALID_DOCUMENT_ENVELOPE");
    }
    const placeholders=deviceIds.map(()=>"?").join(",");
    const targets=await env.DB.prepare(
      "SELECT d.id AS device_id,d.user_id,u.role,u.status AS user_status,d.status AS device_status FROM devices d JOIN users u ON u.id=d.user_id WHERE d.org_id=? AND d.id IN ("+placeholders+")"
    ).bind(a.orgId,...deviceIds).all();
    const targetRows=targets.results||[];
    if(targetRows.length!==deviceIds.length || targetRows.some(d=>
      d.user_status!=="ACTIVE" || d.device_status!=="APPROVED" ||
      (a.role==="supervisor" && d.role!=="technician"))) {
      return error("One or more target devices are not approved or cannot be managed by this role",403,"INVALID_DOCUMENT_TARGET");
    }
    const targetSet=new Set(targetRows.map(d=>d.device_id));
    if(deviceIds.some(id=>!targetSet.has(id))) return error("Invalid document recipient",403,"INVALID_DOCUMENT_TARGET");
    const id=typeof b.documentId==="string"?b.documentId:"";
    if(!/^[0-9a-f-]{36}$/i.test(id)) return error("A client-generated document UUID is required before encrypting recipient keys",400,"INVALID_DOCUMENT_ID");
    const storageKey=a.orgId+"/"+id+"/document.s14",t=now();
    const statements=[
      env.DB.prepare("INSERT INTO documents(id,org_id,name,description,mime_type,plaintext_size,ciphertext_size,ciphertext_sha256,storage_key,version,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,'UPLOADING',?,?)")
        .bind(id,a.orgId,name,description,mimeType,plainSize,cipherSize,cipherHash,storageKey,a.id,t)
    ];
    const userByDevice=new Map(targetRows.map(d=>[d.device_id,d.user_id]));
    for(const grant of b.envelopes) {
      statements.push(env.DB.prepare(
        "INSERT INTO document_device_grants(id,org_id,document_id,user_id,device_id,envelope_json,status,created_at) VALUES(?,?,?,?,?,?,'ACTIVE',?)"
      ).bind(uuid(),a.orgId,id,userByDevice.get(grant.deviceId),grant.deviceId,JSON.stringify(grant.envelope),t));
    }
    try { await env.DB.batch(statements); }
    catch { return error("Document record could not be created",409,"DOCUMENT_CREATE_FAILED"); }
    await docAudit(env.DB,a.orgId,id,null,a.id,"DOCUMENT_UPLOAD_CREATED",{name,deviceCount:deviceIds.length,ciphertextSize:cipherSize});
    return reply({ok:true,documentId:id,status:"UPLOADING",ciphertextPath:"/v1/admin/documents/"+id+"/ciphertext"},201);
  }
  let match=path.match(/^\/v1\/admin\/documents\/([0-9a-f-]{36})\/ciphertext$/i);
  if(match && req.method==="PUT") {
    if(!isSupabaseStorageConfigured(env)) return error("Private document storage is not configured yet",503,"DOCUMENT_STORAGE_NOT_CONFIGURED");
    const id=match[1];
    const doc=await env.DB.prepare(
      "SELECT id,org_id,storage_key,ciphertext_size,ciphertext_sha256,status FROM documents WHERE id=? AND org_id=?"
    ).bind(id,a.orgId).first();
    if(!doc || doc.status!=="UPLOADING") return error("Upload record not found or no longer writable",404,"DOCUMENT_NOT_FOUND");
    const declared=Number(req.headers.get("Content-Length")||0);
    if(declared && declared!==Number(doc.ciphertext_size)) return error("Encrypted file size does not match manifest",400,"DOCUMENT_SIZE_MISMATCH");
    const bytes=new Uint8Array(await req.arrayBuffer());
    if(bytes.length!==Number(doc.ciphertext_size) || bytes.length>MAX_DOCUMENT_CIPHERTEXT) return error("Encrypted file size does not match manifest",400,"DOCUMENT_SIZE_MISMATCH");
    const hash=Array.from(await sha(bytes)).map(x=>x.toString(16).padStart(2,"0")).join("");
    if(hash!==doc.ciphertext_sha256) return error("Encrypted file integrity check failed",400,"DOCUMENT_HASH_MISMATCH");
    try {
      await uploadEncryptedObject(env,doc.storage_key,bytes);
      const t=now();
      await env.DB.prepare("UPDATE documents SET status='PUBLISHED',published_at=? WHERE id=? AND status='UPLOADING'").bind(t,id).run();
      await docAudit(env.DB,a.orgId,id,null,a.id,"DOCUMENT_PUBLISHED",{ciphertextSize:bytes.length,sha256:hash});
      return reply({ok:true,documentId:id,status:"PUBLISHED"});
    } finally {
      bytes.fill(0);
    }
  }
  match=path.match(/^\/v1\/admin\/documents\/([0-9a-f-]{36})\/revoke$/i);
  if(match && req.method==="POST") {
    const id=match[1],t=now();
    const doc=await env.DB.prepare("SELECT id,status FROM documents WHERE id=? AND org_id=?").bind(id,a.orgId).first();
    if(!doc) return error("Document not found",404,"DOCUMENT_NOT_FOUND");
    await env.DB.batch([
      env.DB.prepare("UPDATE documents SET status='REVOKED',revoked_at=? WHERE id=? AND org_id=?").bind(t,id,a.orgId),
      env.DB.prepare("UPDATE document_device_grants SET status='REVOKED',revoked_at=? WHERE document_id=? AND org_id=? AND status='ACTIVE'").bind(t,id,a.orgId)
    ]);
    await docAudit(env.DB,a.orgId,id,null,a.id,"DOCUMENT_REVOKED",{});
    return reply({ok:true,documentId:id,status:"REVOKED"});
  }
  match=path.match(/^\/v1\/admin\/documents\/([0-9a-f-]{36})\/devices\/([0-9a-f-]{36})\/revoke$/i);
  if(match && req.method==="POST") {
    const id=match[1],deviceId=match[2];
    const grant=await env.DB.prepare(
      "SELECT g.id,g.user_id,u.role FROM document_device_grants g JOIN users u ON u.id=g.user_id WHERE g.document_id=? AND g.device_id=? AND g.org_id=? AND g.status='ACTIVE'"
    ).bind(id,deviceId,a.orgId).first();
    if(!grant) return error("Active document grant not found",404,"DOCUMENT_GRANT_NOT_FOUND");
    if(a.role==="supervisor" && grant.role!=="technician") return error("Supervisors can revoke Technician grants only",403,"INSUFFICIENT_ROLE");
    const t=now();
    await env.DB.prepare("UPDATE document_device_grants SET status='REVOKED',revoked_at=? WHERE id=?").bind(t,grant.id).run();
    await docAudit(env.DB,a.orgId,id,deviceId,a.id,"DOCUMENT_DEVICE_GRANT_REVOKED",{});
    return reply({ok:true,documentId:id,deviceId,status:"REVOKED"});
  }
  match=path.match(/^\/v1\/admin\/documents\/([0-9a-f-]{36})\/delete$/i);
  if(match && req.method==="POST") {
    if(!isSupabaseStorageConfigured(env)) return error("Private document storage is not configured yet",503,"DOCUMENT_STORAGE_NOT_CONFIGURED");
    const id=match[1];
    const doc=await env.DB.prepare("SELECT storage_key FROM documents WHERE id=? AND org_id=?").bind(id,a.orgId).first();
    if(!doc) return error("Document not found",404,"DOCUMENT_NOT_FOUND");
    await deleteEncryptedObject(env,doc.storage_key);
    const t=now();
    await env.DB.batch([
      env.DB.prepare("UPDATE documents SET status='DELETED',revoked_at=? WHERE id=? AND org_id=?").bind(t,id,a.orgId),
      env.DB.prepare("UPDATE document_device_grants SET status='REVOKED',revoked_at=? WHERE document_id=? AND org_id=?").bind(t,id,a.orgId)
    ]);
    await docAudit(env.DB,a.orgId,id,null,a.id,"DOCUMENT_DELETED",{});
    return reply({ok:true,documentId:id,status:"DELETED"});
  }
  return error("Document admin endpoint not found",404,"NOT_FOUND");
}
async function userDocumentRoute(req,env,a,path) {
  const idMatch=path.match(/^\/v1\/documents\/([0-9a-f-]{36})\/ciphertext$/i);
  if(req.method==="GET" && path==="/v1/documents") {
    const result=await env.DB.prepare(
      "SELECT d.id,d.name,d.description,d.mime_type AS mimeType,d.plaintext_size AS plaintextSize,d.ciphertext_size AS ciphertextSize,d.ciphertext_sha256 AS ciphertextSha256,d.version,d.created_at AS createdAt,g.id AS grantId,g.envelope_json AS envelopeJson FROM document_device_grants g JOIN documents d ON d.id=g.document_id WHERE g.org_id=? AND g.user_id=? AND g.device_id=? AND g.status='ACTIVE' AND d.status='PUBLISHED' ORDER BY d.name COLLATE NOCASE"
    ).bind(a.orgId,a.id,a.deviceId).all();
    const t=now();
    const documents=[];
    for(const row of result.results||[]) {
      const offlineGrant=await signJwt({
        iss:"s14-access-control",aud:"s14-android",typ:"document_lease",
        org:a.orgId,uid:a.id,did:a.deviceId,doc:row.id,gid:row.grantId,
        sha256:row.ciphertextSha256,version:Number(row.version),iat:t,exp:t+OFFLINE_TTL
      },env);
      documents.push({
        documentId:row.id,name:row.name,description:row.description,mimeType:row.mimeType,
        plaintextSize:Number(row.plaintextSize),ciphertextSize:Number(row.ciphertextSize),
        ciphertextSha256:row.ciphertextSha256,version:Number(row.version),
        grantId:row.grantId,envelope:JSON.parse(row.envelopeJson),offlineGrant,offlineGrantExpiresAt:t+OFFLINE_TTL
      });
    }
    return reply({ok:true,documents});
  }
  if(req.method==="GET" && idMatch) {
    if(!isSupabaseStorageConfigured(env)) return error("Private document storage is not configured yet",503,"DOCUMENT_STORAGE_NOT_CONFIGURED");
    const id=idMatch[1];
    const doc=await env.DB.prepare(
      "SELECT d.id,d.storage_key,d.ciphertext_size,d.ciphertext_sha256,d.status,g.id AS grant_id FROM documents d JOIN document_device_grants g ON g.document_id=d.id WHERE d.id=? AND d.org_id=? AND g.user_id=? AND g.device_id=? AND g.status='ACTIVE' AND d.status='PUBLISHED' LIMIT 1"
    ).bind(id,a.orgId,a.id,a.deviceId).first();
    if(!doc) return error("Document is not assigned to this account/device",403,"DOCUMENT_ACCESS_DENIED");
    const object=await downloadEncryptedObject(env,doc.storage_key);
    if(!object) return error("Encrypted document object is missing",404,"DOCUMENT_OBJECT_NOT_FOUND");
    const storedLength=Number(object.headers.get("Content-Length")||0);
    if(storedLength && storedLength!==Number(doc.ciphertext_size)) {
      await object.body?.cancel().catch(()=>{});
      return error("Encrypted document size does not match its manifest",502,"DOCUMENT_STORAGE_SIZE_MISMATCH");
    }
    return new Response(object.body,{
      status:200,
      headers:{
        "Content-Type":"application/octet-stream",
        "Content-Length":String(doc.ciphertext_size),
        "Cache-Control":"private, no-store, max-age=0",
        "Pragma":"no-cache",
        "X-Content-Type-Options":"nosniff",
        "X-S14-Document-SHA256":doc.ciphertext_sha256,
        "X-S14-Document-Id":id
      }
    });
  }
  return error("Document endpoint not found",404,"NOT_FOUND");
}

async function admin(req,env,a,path) {
  if(!["master_admin","supervisor"].includes(a.role)) return error("Admin permission required",403,"INSUFFICIENT_ROLE");
  if(path==="/v1/admin/invitations"&&req.method==="GET") {
    const rows=await env.DB.prepare(
      "SELECT i.id,i.user_id,i.expires_at,i.claimed_at,i.claimed_device_id,i.created_at,u.username,u.display_name,u.role,d.status AS device_status " +
      "FROM invitations i JOIN users u ON u.id=i.user_id LEFT JOIN devices d ON d.id=i.claimed_device_id " +
      "WHERE i.org_id=? AND (i.expires_at>? OR (i.claimed_at IS NOT NULL AND d.status='PENDING')) ORDER BY i.created_at DESC"
    ).bind(a.orgId,now()).all();
    const invitations=(rows.results||[]).map(row=>({
      id:row.id,userId:row.user_id,username:row.username,displayName:row.display_name,role:row.role,
      expiresAt:Number(row.expires_at),claimedAt:row.claimed_at==null?null:Number(row.claimed_at),
      claimedDeviceId:row.claimed_device_id||null,
      status:row.claimed_at!=null?(row.device_status==="PENDING"?"PENDING_APPROVAL":"CLAIMED"):"OPEN"
    }));
    return reply({ok:true,invitations});
  }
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
    let userId=b.userId,user,newUser=false,reactivateUser=false;
    if(!userId) {
      if(!validUser(b.username)||typeof b.displayName!=="string"||b.displayName.trim().length<2||b.displayName.trim().length>100) return error("User profile invalid",400,"INVALID_USER");
      const username=b.username.trim().toLowerCase();
      user=await env.DB.prepare("SELECT id,username,display_name,role,status FROM users WHERE org_id=? AND username=? LIMIT 1").bind(a.orgId,username).first();
      if(user) {
        if(user.role!==role) return error("Username already exists with a different role",409,"INVITATION_CONFLICT");
        if(user.status==="DISABLED") reactivateUser=true;
        else if(!["INVITED","ACTIVE"].includes(user.status)) return error("User cannot receive an invitation",409,"INVITATION_CONFLICT");
        userId=user.id;
      } else {
        userId=uuid();user={id:userId,username,display_name:b.displayName.trim(),role,status:"INVITED"};newUser=true;
      }
    } else {
      user=await env.DB.prepare("SELECT id,username,display_name,role,status FROM users WHERE id=? AND org_id=?").bind(userId,a.orgId).first();
      if(!user||user.status!=="ACTIVE") return error("Active user not found",404,"USER_NOT_FOUND");
      if(a.role==="supervisor"&&user.role!=="technician") return error("Supervisors may manage Technicians only",403,"INSUFFICIENT_ROLE");
    }
    const id=uuid(),activationToken=token(),t=now(),exp=t+INVITE_TTL,hash=await shaHex(activationToken);
    try {
      const batch=[];
      if(newUser) batch.push(env.DB.prepare("INSERT INTO users(id,org_id,username,display_name,role,status,token_version,created_at,updated_at) VALUES(?,?,?,?,?,'INVITED',1,?,?)").bind(userId,a.orgId,user.username,user.display_name,role,t,t));
      if(reactivateUser) batch.push(env.DB.prepare("UPDATE users SET status='INVITED',display_name=?,token_version=token_version+1,updated_at=?,disabled_at=NULL WHERE id=? AND org_id=? AND status='DISABLED'").bind(user.display_name,t,userId,a.orgId));
      batch.push(env.DB.prepare("INSERT INTO invitations(id,org_id,user_id,token_hash,expires_at,created_by,created_at) VALUES(?,?,?,?,?,?,?)").bind(id,a.orgId,userId,hash,exp,a.id,t));
      await env.DB.batch(batch);
    } catch { return error("Could not create invitation; username may already exist",409,"INVITATION_CONFLICT"); }
    await audit(env.DB,a.orgId,a.id,"INVITATION_CREATED","user",userId,{role,id});
    return reply({ok:true,user:{id:userId,username:user.username,displayName:user.display_name,role:user.role},invitation:{id,activationToken,expiresAt:exp}},201);
  }
  const inviteMatch=path.match(/^\\/v1\\/admin\\/invitations\\/([0-9a-f-]{36})$/i);
  if(inviteMatch&&req.method==="DELETE") {
    const invitationId=inviteMatch[1];
    const invitation=await env.DB.prepare(
      "SELECT i.id,i.user_id,i.claimed_device_id,u.role,u.status user_status,u.username FROM invitations i JOIN users u ON u.id=i.user_id WHERE i.id=? AND i.org_id=?"
    ).bind(invitationId,a.orgId).first();
    if(!invitation) return error("Invitation not found",404,"INVITATION_NOT_FOUND");
    if(a.role==="supervisor"&&invitation.role!=="technician")
      return error("Supervisors may cancel Technician invitations only",403,"INSUFFICIENT_ROLE");
    const t=now();
    const remaining=await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM invitations WHERE user_id=? AND org_id=? AND id<>? AND expires_at>?"
    ).bind(invitation.user_id,a.orgId,invitationId,t).first();
    const statements=[env.DB.prepare("DELETE FROM invitations WHERE id=? AND org_id=?").bind(invitationId,a.orgId)];
    if(invitation.claimed_device_id) statements.push(env.DB.prepare(
      "UPDATE devices SET status='REVOKED',token_version=token_version+1 WHERE id=? AND status='PENDING'"
    ).bind(invitation.claimed_device_id));
    if(invitation.user_status==="INVITED"&&Number(remaining?.n||0)===0) {
      statements.push(env.DB.prepare("UPDATE users SET status='DISABLED',token_version=token_version+1,updated_at=?,disabled_at=? WHERE id=? AND status='INVITED'").bind(t,t,invitation.user_id));
      statements.push(env.DB.prepare("UPDATE devices SET status='REVOKED',token_version=token_version+1 WHERE user_id=? AND status='PENDING'").bind(invitation.user_id));
    }
    await env.DB.batch(statements);
    await audit(env.DB,a.orgId,a.id,"INVITATION_CANCELLED","invitation",invitationId,{username:invitation.username,claimedDeviceId:invitation.claimed_device_id||null});
    return reply({ok:true,invitationId,status:"CANCELLED"});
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
  const pendingDelete=path.match(/^\\/v1\\/admin\\/devices\\/([0-9a-f-]{36})\\/pending$/i);
  if(pendingDelete&&req.method==="DELETE") {
    const did=pendingDelete[1];
    const device=await env.DB.prepare(
      "SELECT d.id,d.user_id,d.status,u.role,u.username FROM devices d JOIN users u ON u.id=d.user_id WHERE d.id=? AND d.org_id=?"
    ).bind(did,a.orgId).first();
    if(!device) return error("Device request not found",404,"DEVICE_NOT_FOUND");
    if(device.status!=="PENDING") return error("Only pending requests can be removed",409,"DEVICE_STATE");
    if(a.role==="supervisor"&&device.role!=="technician")
      return error("Supervisors may manage Technician devices only",403,"INSUFFICIENT_ROLE");
    await env.DB.batch([
      env.DB.prepare("UPDATE devices SET status='REVOKED',token_version=token_version+1 WHERE id=? AND status='PENDING'").bind(did),
      env.DB.prepare("DELETE FROM invitations WHERE claimed_device_id=? AND org_id=?").bind(did,a.orgId)
    ]);
    await audit(env.DB,a.orgId,a.id,"PENDING_DEVICE_CANCELLED","device",did,{username:device.username});
    return reply({ok:true,deviceId:did,status:"CANCELLED"});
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
    const bootstrapState=await env.DB.prepare("SELECT COUNT(*) n FROM bootstrap_state WHERE singleton=1").first();
    const jwtKeyMatchesPublic=await jwtSigningKeyMatchesPublic(env);
    return reply({
      ok:r?.ok===1,
      service:"s14-access-control",
      region:"APAC",
      storageConfigured:isSupabaseStorageConfigured(env),
      jwtSigningConfigured:typeof env.JWT_PRIVATE_KEY_PKCS8_B64==="string" && env.JWT_PRIVATE_KEY_PKCS8_B64.length>40,
      jwtKeyMatchesPublic,
      bootstrapConfigured:typeof env.BOOTSTRAP_SECRET==="string" && env.BOOTSTRAP_SECRET.length>=32,
      masterAdminInitialized:Number(bootstrapState?.n||0)>0
    });
  }
  if(req.method==="GET"&&path==="/v1/bootstrap/status") {
    const r=await env.DB.prepare("SELECT completed_at FROM bootstrap_state WHERE singleton=1").first();
    return reply({ok:true,initialized:!!r,status:r?"INITIALIZED":"WAITING_FOR_MASTER_ADMIN"});
  }
  if(req.method==="POST"&&path==="/v1/bootstrap/claim") return bootstrap(req,env);
  if(req.method==="POST"&&path==="/v1/invitations/claim") return claimInvite(req,env);
  if(req.method==="POST"&&path==="/v1/auth/master-recovery/challenge") return recoverMasterAdminChallenge(req,env);
  if(req.method==="POST"&&path==="/v1/auth/master-recovery/rebind") return rebindMasterAdminDevice(req,env);
  if(req.method==="POST"&&path==="/v1/auth/challenge") return challenge(req,env);
  if(req.method==="POST"&&path==="/v1/auth/session") return createSession(req,env);
  if(!path.startsWith("/v1/")) return error("Not found",404,"NOT_FOUND");
  const isCipherUpload=req.method==="PUT" && /^\/v1\/admin\/documents\/[0-9a-f-]{36}\/ciphertext$/i.test(path);
  const isDocumentCreate=req.method==="POST" && path==="/v1/admin/documents";
  const auth=await authenticate(req,env,isCipherUpload?MAX_DOCUMENT_CIPHERTEXT:(isDocumentCreate?128*1024:16384));
  if(auth.response) return auth.response;
  const a=auth.actor;
  if(req.method==="GET"&&path==="/v1/me") return reply({ok:true,user:{id:a.id,username:a.username,displayName:a.displayName,role:a.role},device:{id:a.deviceId},organizationId:a.orgId});
  if(req.method==="POST"&&path==="/v1/auth/logout") {
    await env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL").bind(now(),a.sessionId).run();
    return reply({ok:true,loggedOut:true});
  }
  if(isDocumentAdminRoute(path)) return documentAdmin(req,env,a,path);
  if(path.startsWith("/v1/documents")) return userDocumentRoute(req,env,a,path);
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