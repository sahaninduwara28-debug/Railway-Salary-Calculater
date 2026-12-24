const DEFAULT_BUCKET = "s14-private-documents";
const MAX_OBJECT_PATH_LENGTH = 512;

function storageConfig(env) {
  const rawUrl = typeof env?.SUPABASE_URL === "string" ? env.SUPABASE_URL.trim() : "";
  const secret = typeof env?.SUPABASE_SECRET_KEY === "string" ? env.SUPABASE_SECRET_KEY : "";
  const bucket = typeof env?.SUPABASE_BUCKET === "string" && env.SUPABASE_BUCKET.trim()
    ? env.SUPABASE_BUCKET.trim()
    : DEFAULT_BUCKET;

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Supabase Storage URL is not configured");
  }

  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".supabase.co") ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== "" && url.pathname !== "/")
  ) {
    throw new Error("Supabase Storage URL is invalid");
  }
  if (secret.length < 20 || /[\r\n]/.test(secret)) {
    throw new Error("Supabase Storage secret is not configured");
  }
  if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(bucket)) {
    throw new Error("Supabase Storage bucket name is invalid");
  }

  return { baseUrl: url.origin, secret, bucket };
}

function objectPathSegments(path) {
  if (
    typeof path !== "string" ||
    path.length < 1 ||
    path.length > MAX_OBJECT_PATH_LENGTH ||
    path.startsWith("/") ||
    path.endsWith("/")
  ) {
    throw new Error("Supabase Storage object path is invalid");
  }
  const segments = path.split("/");
  if (segments.some((part) => !part || part === "." || part === ".." || /[\u0000-\u001f\\]/.test(part))) {
    throw new Error("Supabase Storage object path is invalid");
  }
  return segments.map(encodeURIComponent).join("/");
}

function objectUrl(config, path) {
  return `${config.baseUrl}/storage/v1/object/${encodeURIComponent(config.bucket)}/${objectPathSegments(path)}`;
}

function authHeaders(config) {
  return {
    apikey: config.secret,
    Authorization: `Bearer ${config.secret}`,
    "Cache-Control": "no-store",
  };
}

export function isSupabaseStorageConfigured(env) {
  try {
    storageConfig(env);
    return true;
  } catch {
    return false;
  }
}

export async function uploadEncryptedObject(env, path, bytes, fetcher = fetch) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1) {
    throw new Error("Encrypted document payload is invalid");
  }
  const config = storageConfig(env);
  const response = await fetcher(objectUrl(config, path), {
    method: "POST",
    headers: {
      ...authHeaders(config),
      "Content-Type": "application/octet-stream",
      "x-upsert": "true",
    },
    body: bytes,
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Supabase Storage upload failed (${response.status})`);
  }
  await response.body?.cancel().catch(() => {});
}

export async function downloadEncryptedObject(env, path, fetcher = fetch) {
  const config = storageConfig(env);
  const response = await fetcher(objectUrl(config, path), {
    method: "GET",
    headers: {
      ...authHeaders(config),
      Accept: "application/octet-stream",
    },
  });
  if (response.status === 404) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Supabase Storage download failed (${response.status})`);
  }
  return response;
}

export async function deleteEncryptedObject(env, path, fetcher = fetch) {
  const config = storageConfig(env);
  const response = await fetcher(
    `${config.baseUrl}/storage/v1/object/${encodeURIComponent(config.bucket)}`,
    {
      method: "DELETE",
      headers: {
        ...authHeaders(config),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefixes: [path] }),
    },
  );
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Supabase Storage delete failed (${response.status})`);
  }
  await response.body?.cancel().catch(() => {});
}
