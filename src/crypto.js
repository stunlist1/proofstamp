// ProofStamp cryptography: Ed25519 signing (Web Crypto), canonical JSON, SHA-256.

const te = new TextEncoder();
const td = new TextDecoder();

export function b64urlEncode(bytes) {
  let s = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function b64urlDecode(str) {
  let s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function toHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256HexBytes(bytes) {
  return toHex(await crypto.subtle.digest("SHA-256", bytes));
}

export async function sha256Hex(str) {
  return sha256HexBytes(te.encode(String(str)));
}

// Deterministic JSON: object keys sorted recursively, no whitespace. Arrays keep order.
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map((v) => canonicalJson(v === undefined ? null : v)).join(",") + "]";
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

let cached = null; // { priv, pub, publicJwk, kid }

async function kidFor(x) {
  // RFC 7638 JWK thumbprint for OKP keys
  const thumb = canonicalJson({ crv: "Ed25519", kty: "OKP", x });
  return b64urlEncode(new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(thumb))));
}

export async function getSigner(env) {
  if (cached) return cached;
  const raw = env.PROOFSTAMP_SIGNING_JWK;
  if (!raw) throw new Error("Signing key not configured.");
  const jwk = typeof raw === "string" ? JSON.parse(raw) : raw;
  const privJwk = { kty: "OKP", crv: "Ed25519", x: jwk.x, d: jwk.d, ext: true };
  const priv = await crypto.subtle.importKey("jwk", privJwk, { name: "Ed25519" }, false, ["sign"]);
  const publicJwk = { kty: "OKP", crv: "Ed25519", x: jwk.x };
  const pub = await crypto.subtle.importKey("jwk", publicJwk, { name: "Ed25519" }, true, ["verify"]);
  const kid = await kidFor(jwk.x);
  cached = { priv, pub, publicJwk: { ...publicJwk, kid, alg: "EdDSA", use: "sig" }, kid };
  return cached;
}

export async function getJwks(env) {
  const s = await getSigner(env);
  return { keys: [s.publicJwk] };
}

// Sign a receipt object. Returns { signed_payload, signature_b64url }.
export async function signReceipt(env, receipt) {
  const s = await getSigner(env);
  const payload = canonicalJson(receipt);
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, s.priv, te.encode(payload));
  return { signed_payload: payload, signature_b64url: b64urlEncode(new Uint8Array(sig)), kid: s.kid };
}

// Verify signature over the canonical JSON of the receipt using the public key.
export async function verifyReceiptSignature(env, receipt, signatureB64url) {
  const s = await getSigner(env);
  let sig;
  try {
    sig = b64urlDecode(signatureB64url);
  } catch {
    return false;
  }
  if (sig.length !== 64) return false;
  try {
    return await crypto.subtle.verify({ name: "Ed25519" }, s.pub, sig, te.encode(canonicalJson(receipt)));
  } catch {
    return false;
  }
}

export function randomId(bytes = 9) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return b64urlEncode(b);
}

export { te, td };
