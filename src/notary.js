// ProofStamp core: notarization, signed change-diff, and verification.

import { getSigner, signReceipt, verifyReceiptSignature, randomId, sha256Hex } from "./crypto.js";
import { buildUrlSubject, buildTextSubject } from "./fetch.js";
import { site, incrementStat } from "./payments.js";

export const VERSION = "1.0.0";
const MAX_STORED_TEXT = 400000; // chars of canonical text kept for diffs
const MAX_TEXT_INPUT = 500000;

export function proofLinks(env, id) {
  const s = site(env);
  return {
    proof_url: s + "/proof/" + id,
    badge_url: s + "/api/badge.svg?id=" + id,
    json_url: s + "/proof/" + id + "?format=json",
    verify_url: s + "/api/verify?id=" + id,
    jwks_url: s + "/.well-known/jwks.json",
  };
}

export async function loadRecord(env, id) {
  if (!env.PROOFSTAMP_KV || !id) return null;
  const clean = String(id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  if (!clean) return null;
  const raw = await env.PROOFSTAMP_KV.get("proof:" + clean);
  if (raw) return JSON.parse(raw);
  const d = await env.PROOFSTAMP_KV.get("diff:" + clean);
  if (d) return JSON.parse(d);
  return null;
}

function excerptOf(text) {
  const t = String(text || "").replace(/\n/g, " ");
  return t.length > 280 ? t.slice(0, 277) + "..." : t;
}

// input: { url } or { text, label }
export async function notarize(env, input) {
  let subject;
  if (input.url) {
    subject = await buildUrlSubject(input.url);
  } else if (input.text !== undefined && input.text !== null && String(input.text).length) {
    const t = typeof input.text === "string" ? input.text : JSON.stringify(input.text);
    if (t.length > MAX_TEXT_INPUT) return { ok: false, status: 413, error: "Text too large (max " + MAX_TEXT_INPUT + " characters)." };
    subject = await buildTextSubject(t, input.label);
  } else {
    return { ok: false, status: 400, error: "Provide either { url } or { text, label }." };
  }
  if (!subject.ok) return { ok: false, status: 400, error: subject.error };

  const signer = await getSigner(env);
  const id = randomId(9);
  const receipt = {
    id,
    version: VERSION,
    type: "proofstamp.notarization",
    issued_at: new Date().toISOString(),
    subject_type: subject.subject_type,
    url: subject.url,
    final_url: subject.final_url,
    http_status: subject.http_status,
    title: subject.title,
    content_sha256: subject.content_sha256,
    raw_sha256: subject.raw_sha256,
    excerpt: excerptOf(subject.canonical_text),
    byte_length: subject.byte_length,
    signer_kid: signer.kid,
  };
  const signed = await signReceipt(env, receipt);
  const storedText = subject.canonical_text.length > MAX_STORED_TEXT ? subject.canonical_text.slice(0, MAX_STORED_TEXT) : subject.canonical_text;
  const record = {
    kind: "proof",
    receipt,
    signature_b64url: signed.signature_b64url,
    signed_payload: signed.signed_payload,
    canonical_text: storedText,
    canonical_text_truncated: storedText.length < subject.canonical_text.length,
    content_kind: subject.content_kind,
    response_headers: subject.response_headers,
    redirect_chain: subject.redirect_chain,
    truncated_fetch: subject.truncated,
  };
  if (env.PROOFSTAMP_KV) await env.PROOFSTAMP_KV.put("proof:" + id, JSON.stringify(record));
  await incrementStat(env, "stamps", 1);
  await incrementStat(env, subject.subject_type === "url" ? "url_stamps" : "text_stamps", 1);
  return { ok: true, record, response: presentProof(env, record) };
}

export function presentProof(env, record) {
  const links = proofLinks(env, record.receipt.id);
  return {
    ok: true,
    id: record.receipt.id,
    receipt: record.receipt,
    signature_b64url: record.signature_b64url,
    signature_algorithm: "Ed25519",
    signed_payload: record.signed_payload,
    signature_note: "signature_b64url is an Ed25519 signature over signed_payload (canonical JSON of receipt: keys sorted recursively, no whitespace, UTF-8). Verify offline with the public key at jwks_url.",
    content_kind: record.content_kind,
    response_headers: record.response_headers,
    redirect_chain: record.redirect_chain,
    ...links,
  };
}

// ---------- diff ----------

function splitLines(text) {
  return String(text || "").split("\n").filter((l) => l.length > 0);
}

// Line diff. Uses LCS for moderate inputs, falls back to multiset comparison for very large ones.
export function lineDiff(aLines, bLines) {
  const n = aLines.length, m = bLines.length;
  const ops = [];
  if (n * m <= 4000000 && n <= 6000 && m <= 6000) {
    // trim common prefix/suffix
    let start = 0;
    while (start < n && start < m && aLines[start] === bLines[start]) start++;
    let endA = n, endB = m;
    while (endA > start && endB > start && aLines[endA - 1] === bLines[endB - 1]) { endA--; endB--; }
    const A = aLines.slice(start, endA), B = bLines.slice(start, endB);
    const N = A.length, M = B.length;
    const w = M + 1;
    const dp = new Uint32Array((N + 1) * w);
    for (let i = N - 1; i >= 0; i--) {
      for (let j = M - 1; j >= 0; j--) {
        dp[i * w + j] = A[i] === B[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < N && j < M) {
      if (A[i] === B[j]) { ops.push({ t: "=", line: A[i] }); i++; j++; }
      else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { ops.push({ t: "-", line: A[i] }); i++; }
      else { ops.push({ t: "+", line: B[j] }); j++; }
    }
    while (i < N) ops.push({ t: "-", line: A[i++] });
    while (j < M) ops.push({ t: "+", line: B[j++] });
  } else {
    const count = (arr) => { const mp = new Map(); for (const l of arr) mp.set(l, (mp.get(l) || 0) + 1); return mp; };
    const ca = count(aLines), cb = count(bLines);
    for (const [l, c] of ca) { const d = c - (cb.get(l) || 0); for (let k = 0; k < d; k++) ops.push({ t: "-", line: l }); }
    for (const [l, c] of cb) { const d = c - (ca.get(l) || 0); for (let k = 0; k < d; k++) ops.push({ t: "+", line: l }); }
  }
  let added = 0, removed = 0;
  const hunks = [];
  let cur = null;
  for (const op of ops) {
    if (op.t === "+") added++;
    if (op.t === "-") removed++;
    if (op.t === "=") { if (cur) { hunks.push(cur); cur = null; } continue; }
    if (!cur) cur = { removed: [], added: [] };
    const clip = op.line.length > 300 ? op.line.slice(0, 297) + "..." : op.line;
    if (op.t === "-") { if (cur.removed.length < 20) cur.removed.push(clip); }
    else if (cur.added.length < 20) cur.added.push(clip);
  }
  if (cur) hunks.push(cur);
  return { added, removed, hunks: hunks.slice(0, 12), hunks_total: hunks.length };
}

async function getProofRecord(env, id) {
  if (!env.PROOFSTAMP_KV || !id) return null;
  const clean = String(id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  const raw = clean ? await env.PROOFSTAMP_KV.get("proof:" + clean) : null;
  return raw ? JSON.parse(raw) : null;
}

// input: { proof_id_a, proof_id_b } or { proof_id, url } or { proof_id, text }
export async function diffProofs(env, input) {
  let a, b, mode;
  let newProof = null;
  if (input.proof_id_a && input.proof_id_b) {
    mode = "proof_vs_proof";
    a = await getProofRecord(env, input.proof_id_a);
    b = await getProofRecord(env, input.proof_id_b);
    if (!a) return { ok: false, status: 404, error: "proof_id_a not found: " + input.proof_id_a };
    if (!b) return { ok: false, status: 404, error: "proof_id_b not found: " + input.proof_id_b };
  } else if (input.proof_id && (input.url || input.text)) {
    mode = input.url ? "proof_vs_live_url" : "proof_vs_text";
    a = await getProofRecord(env, input.proof_id);
    if (!a) return { ok: false, status: 404, error: "proof_id not found: " + input.proof_id };
    const n = await notarize(env, input.url ? { url: input.url } : { text: input.text, label: input.label });
    if (!n.ok) return n;
    b = n.record;
    newProof = presentProof(env, b);
  } else {
    return { ok: false, status: 400, error: "Provide { proof_id_a, proof_id_b } or { proof_id, url }." };
  }
  const ra = a.receipt, rb = b.receipt;
  const d = lineDiff(splitLines(a.canonical_text), splitLines(b.canonical_text));
  const contentChanged = ra.content_sha256 !== rb.content_sha256;
  const signer = await getSigner(env);
  const id = randomId(9);
  const receipt = {
    id,
    version: VERSION,
    type: "proofstamp.diff",
    issued_at: new Date().toISOString(),
    mode,
    proof_id_a: ra.id,
    proof_id_b: rb.id,
    issued_at_a: ra.issued_at,
    issued_at_b: rb.issued_at,
    content_sha256_a: ra.content_sha256,
    content_sha256_b: rb.content_sha256,
    raw_sha256_a: ra.raw_sha256,
    raw_sha256_b: rb.raw_sha256,
    changed: contentChanged,
    raw_changed: ra.raw_sha256 !== rb.raw_sha256,
    lines_added: d.added,
    lines_removed: d.removed,
    hunks: d.hunks,
    hunks_total: d.hunks_total,
    signer_kid: signer.kid,
  };
  const signed = await signReceipt(env, receipt);
  const record = { kind: "diff", receipt, signature_b64url: signed.signature_b64url, signed_payload: signed.signed_payload };
  if (env.PROOFSTAMP_KV) await env.PROOFSTAMP_KV.put("diff:" + id, JSON.stringify(record));
  await incrementStat(env, "diffs", 1);
  if (contentChanged) await incrementStat(env, "changes_detected", 1);
  const s = site(env);
  return {
    ok: true,
    response: {
      ok: true,
      id,
      changed: contentChanged,
      summary: contentChanged
        ? "Content changed: " + d.added + " line(s) added, " + d.removed + " line(s) removed since proof " + ra.id + "."
        : "No change: canonical content SHA-256 is identical to proof " + ra.id + ".",
      receipt,
      signature_b64url: signed.signature_b64url,
      signature_algorithm: "Ed25519",
      signed_payload: signed.signed_payload,
      diff_url: s + "/proof/" + id,
      verify_url: s + "/api/verify?id=" + id,
      jwks_url: s + "/.well-known/jwks.json",
      new_proof: newProof,
    },
  };
}

// ---------- verify ----------

export async function verifyById(env, id) {
  const rec = await loadRecord(env, id);
  if (!rec) return { ok: false, status: 404, valid: false, error: "Proof not found: " + id };
  const sigOk = await verifyReceiptSignature(env, rec.receipt, rec.signature_b64url);
  await incrementStat(env, "verifications", 1);
  const signer = await getSigner(env);
  return {
    ok: true,
    status: 200,
    body: {
      valid: sigOk,
      signature_valid: sigOk,
      stored: true,
      kind: rec.kind,
      id: rec.receipt.id,
      receipt: rec.receipt,
      signature_b64url: rec.signature_b64url,
      signed_payload: rec.signed_payload,
      signer_kid: signer.kid,
      jwks_url: site(env) + "/.well-known/jwks.json",
      proof_url: site(env) + "/proof/" + rec.receipt.id,
    },
  };
}

export async function verifySubmitted(env, body) {
  let receipt = body?.receipt;
  let signature = body?.signature_b64url || body?.signature;
  if (!receipt && body && typeof body === "object" && body.id && body.content_sha256 !== undefined) {
    receipt = { ...body };
    signature = signature || receipt.signature_b64url;
    delete receipt.signature_b64url;
  }
  if (!receipt || typeof receipt !== "object" || !signature) {
    return { ok: false, status: 400, body: { valid: false, error: "Provide { receipt, signature_b64url }." } };
  }
  const sigOk = await verifyReceiptSignature(env, receipt, signature);
  let storedMatch = null;
  if (receipt.id && env.PROOFSTAMP_KV) {
    const rec = await loadRecord(env, receipt.id);
    if (rec) storedMatch = rec.signed_payload === (await import("./crypto.js")).canonicalJson(receipt);
  }
  await incrementStat(env, "verifications", 1);
  const signer = await getSigner(env);
  return {
    ok: true,
    status: 200,
    body: {
      valid: sigOk && storedMatch !== false,
      signature_valid: sigOk,
      matches_stored_record: storedMatch,
      receipt,
      signer_kid: signer.kid,
      jwks_url: site(env) + "/.well-known/jwks.json",
    },
  };
}

export { sha256Hex };
