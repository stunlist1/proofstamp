// ProofStamp SSRF-safe fetcher and canonical content extraction. Deterministic, zero LLM cost.

import { sha256Hex, sha256HexBytes, td } from "./crypto.js";

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /\.home\.arpa$/i,
  /\.lan$/i,
  /^metadata\.google\.internal$/i,
  /^instance-data$/i,
];

export function isPrivateIp(ip) {
  const h = String(ip || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (h.includes(":")) {
    if (h === "::1" || h === "::") return true;
    if (h.startsWith("fe8") || h.startsWith("fe9") || h.startsWith("fea") || h.startsWith("feb")) return true;
    if (h.startsWith("fc") || h.startsWith("fd")) return true;
    if (h.startsWith("ff")) return true;
    const m = h.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return isPrivateIp(m[1]);
    if (h.startsWith("::ffff:")) return true;
    if (h.startsWith("2001:db8")) return true;
    return false;
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = m.slice(1).map(Number);
  if (m.slice(1).some((x) => Number(x) > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateOrBlockedHost(hostname) {
  const h = String(hostname || "").trim().toLowerCase();
  if (!h) return true;
  for (const p of PRIVATE_HOST_PATTERNS) if (p.test(h)) return true;
  const bare = h.replace(/^\[|\]$/g, "");
  if (bare.includes(":")) return isPrivateIp(bare) || bare.startsWith("::ffff:");
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(bare)) return true; // integer/hex IP tricks
  if (/^\d+\.\d+\.\d+\.\d+$/.test(bare)) return isPrivateIp(bare);
  if (/^\d+\.\d+\.\d+$/.test(bare) || /^0\d/.test(bare)) return true; // octal / short forms
  return false;
}

export function validatePublicUrl(raw) {
  let u;
  try {
    const s = String(raw || "").trim();
    if (!s) return { ok: false, error: "URL is required." };
    if (s.length > 4096) return { ok: false, error: "URL is too long (max 4096 characters)." };
    u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
  } catch {
    return { ok: false, error: "Invalid URL format." };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, error: "Only http and https URLs are allowed." };
  if (u.username || u.password) return { ok: false, error: "Credentials in URL are not allowed." };
  if (isPrivateOrBlockedHost(u.hostname)) {
    return { ok: false, error: "Blocked host: private, loopback, link-local, or metadata addresses are not allowed (SSRF protection)." };
  }
  if (!u.hostname.includes(".")) return { ok: false, error: "Hostname must be a public domain." };
  if (u.port && !["80", "443", "8080", "8443"].includes(u.port)) return { ok: false, error: "Only standard web ports (80, 443, 8080, 8443) are allowed." };
  return { ok: true, url: u };
}

// Resolve hostname via DNS-over-HTTPS and reject if any address is private/reserved.
async function dnsResolvesPublic(hostname) {
  const bare = hostname.replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(bare) || bare.includes(":")) return { ok: !isPrivateIp(bare) };
  const results = [];
  for (const type of ["A", "AAAA"]) {
    try {
      const r = await fetch("https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(hostname) + "&type=" + type, {
        headers: { Accept: "application/dns-json" },
        signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) continue;
      const j = await r.json();
      for (const a of j.Answer || []) {
        if (a.type === 1 || a.type === 28) results.push(a.data);
      }
    } catch {
      // DNS check unavailable: fall through (literal checks still apply)
    }
  }
  for (const ip of results) {
    if (isPrivateIp(ip)) return { ok: false, ip };
  }
  return { ok: true };
}

const MAX_BYTES = 2 * 1024 * 1024;

export async function safeFetch(rawUrl) {
  const v = validatePublicUrl(rawUrl);
  if (!v.ok) return { ok: false, error: v.error };
  const redirect_chain = [];
  let currentUrl = v.url.toString();
  let finalResp = null;
  for (let hop = 0; hop < 6; hop++) {
    const check = validatePublicUrl(currentUrl);
    if (!check.ok) return { ok: false, error: "Redirect blocked: " + check.error };
    const dns = await dnsResolvesPublic(check.url.hostname);
    if (!dns.ok) return { ok: false, error: "Blocked host: " + check.url.hostname + " resolves to a private or reserved address (SSRF protection)." };
    let resp;
    try {
      resp = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; ProofStamp/1.0; +https://proofstamp.stunlist.com)",
          Accept: "text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.5",
        },
        signal: AbortSignal.timeout(10000),
      });
    } catch (err) {
      return { ok: false, error: "Fetch failed for " + currentUrl + ": " + (err?.message || String(err)) };
    }
    const loc = resp.headers.get("location");
    if (resp.status >= 300 && resp.status < 400 && loc) {
      redirect_chain.push({ url: currentUrl, status: resp.status, location: loc });
      try {
        currentUrl = new URL(loc, currentUrl).toString();
      } catch {
        return { ok: false, error: "Invalid redirect Location header." };
      }
      try { resp.body?.cancel(); } catch {}
      continue;
    }
    finalResp = resp;
    break;
  }
  if (!finalResp) return { ok: false, error: "Too many redirects (exceeded 6 hops)." };

  const reader = finalResp.body?.getReader();
  const chunks = [];
  let total = 0;
  let truncated = false;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.byteLength > MAX_BYTES) {
        chunks.push(value.subarray(0, MAX_BYTES - total));
        total = MAX_BYTES;
        truncated = true;
        try { reader.cancel(); } catch {}
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const bytes = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    bytes.set(c, off);
    off += c.byteLength;
  }
  const headers = {};
  for (const k of ["content-type", "last-modified", "etag", "date", "server", "cache-control", "content-length"]) {
    const val = finalResp.headers.get(k);
    if (val) headers[k] = val.slice(0, 300);
  }
  return {
    ok: true,
    input_url: v.url.toString(),
    final_url: currentUrl,
    http_status: finalResp.status,
    headers,
    redirect_chain,
    bytes,
    truncated,
    content_type: finalResp.headers.get("content-type") || "",
  };
}

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "\u00a9", reg: "\u00ae", mdash: "\u2014", ndash: "\u2013", hellip: "\u2026", rsquo: "\u2019", lsquo: "\u2018", ldquo: "\u201c", rdquo: "\u201d", trade: "\u2122" };

export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (m, e) => {
    try {
      if (e[0] === "#") {
        const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (cp > 0 && cp <= 0x10ffff) return String.fromCodePoint(cp);
        return m;
      }
      const v = NAMED_ENTITIES[e.toLowerCase()];
      return v !== undefined ? v : m;
    } catch {
      return m;
    }
  });
}

function normalizeLines(text) {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "")
    .split("\n")
    .map((l) => l.replace(/[\t\f\v \u00a0]+/g, " ").trim())
    .filter((l) => l.length > 0)
    .join("\n");
}

export function extractTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (m) return decodeEntities(m[1]).replace(/\s+/g, " ").trim().slice(0, 300);
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i);
  if (og) return decodeEntities(og[1]).trim().slice(0, 300);
  return null;
}

// Canonical text: visible text of HTML (scripts/styles/comments removed), pretty-printed JSON with sorted keys, or normalized plain text.
export function canonicalize(bodyText, contentType) {
  const ct = String(contentType || "").toLowerCase();
  const looksHtml = /html|xhtml/.test(ct) || (!ct && /<html|<body|<div|<p\b/i.test(bodyText.slice(0, 2000)));
  if (/json/.test(ct)) {
    try {
      const parsed = JSON.parse(bodyText);
      return { kind: "json", text: stablePretty(parsed), title: null };
    } catch {}
  }
  if (looksHtml) {
    let h = bodyText;
    const title = extractTitle(h);
    h = h.replace(/<!--[\s\S]*?-->/g, " ");
    h = h.replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
    h = h.replace(/<\/?(?:p|div|br|li|ul|ol|h[1-6]|tr|table|section|article|header|footer|nav|blockquote|pre|dd|dt|dl|hr|main|aside|figure|figcaption|option)\b[^>]*>/gi, "\n");
    h = h.replace(/<[^>]+>/g, " ");
    h = decodeEntities(h);
    return { kind: "html", text: normalizeLines(h), title };
  }
  return { kind: "text", text: normalizeLines(bodyText), title: null };
}

function stablePretty(v, indent = 0) {
  const pad = "  ".repeat(indent);
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    return "[\n" + v.map((x) => pad + "  " + stablePretty(x, indent + 1)).join(",\n") + "\n" + pad + "]";
  }
  const keys = Object.keys(v).sort();
  if (!keys.length) return "{}";
  return "{\n" + keys.map((k) => pad + "  " + JSON.stringify(k) + ": " + stablePretty(v[k], indent + 1)).join(",\n") + "\n" + pad + "}";
}

export async function buildUrlSubject(rawUrl) {
  const f = await safeFetch(rawUrl);
  if (!f.ok) return f;
  const bodyText = td.decode(f.bytes);
  const c = canonicalize(bodyText, f.content_type);
  return {
    ok: true,
    subject_type: "url",
    url: f.input_url,
    final_url: f.final_url,
    http_status: f.http_status,
    title: c.title,
    content_kind: c.kind,
    canonical_text: c.text,
    raw_sha256: await sha256HexBytes(f.bytes),
    content_sha256: await sha256Hex(c.text),
    byte_length: f.bytes.byteLength,
    truncated: f.truncated,
    response_headers: f.headers,
    redirect_chain: f.redirect_chain,
  };
}

export async function buildTextSubject(text, label) {
  const t = String(text);
  const canonical = normalizeLines(t);
  return {
    ok: true,
    subject_type: "text",
    url: null,
    final_url: null,
    http_status: null,
    title: label ? String(label).slice(0, 300) : null,
    content_kind: "text",
    canonical_text: canonical,
    raw_sha256: await sha256Hex(t),
    content_sha256: await sha256Hex(canonical),
    byte_length: new TextEncoder().encode(t).byteLength,
    truncated: false,
    response_headers: null,
    redirect_chain: [],
  };
}
