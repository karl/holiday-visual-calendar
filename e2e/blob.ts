import { randomBytes, randomUUID } from "node:crypto";

const files = new Map<string, { data: Buffer; etag: string }>();
export class BlobPreconditionFailedError extends Error {}

export function reset() {
  files.clear();
  const token = "invite." + randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 86400000).toISOString();
  put("invites/current.json", JSON.stringify({ token, expires, used: 0 }), {});
  return token;
}

export function put(path: string, body: string | Buffer, options: { ifMatch?: string }) {
  const current = files.get(path);
  if (options.ifMatch ? current?.etag !== options.ifMatch : current)
    throw new BlobPreconditionFailedError();
  const etag = '"' + randomUUID() + '"';
  files.set(path, { data: Buffer.from(body), etag });
  return { etag };
}

export function get(path: string, options: { headers?: HeadersInit; useCache?: boolean }) {
  if (options.useCache !== false) throw Error("Calendar reads must bypass the cache.");
  const file = files.get(path);
  if (!file) return null;
  // Reproduce the weak ETag returned for a compressed large plan.
  const weak = file.data.length > 1024 && new Headers(options.headers).get("accept-encoding") !== "identity";
  return {
    statusCode: 200, stream: new Response(new Uint8Array(file.data)).body,
    blob: { etag: (weak ? "W/" : "") + file.etag },
  };
}

export async function del(path: string) { files.delete(path); }
