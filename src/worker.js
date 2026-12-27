// ProofStamp Cloudflare Worker — main entrypoint.

import { getJwks, getSigner, verifyReceiptSignature } from "./crypto.js";
import { notarize, diffProofs, verifyById, verifySubmitted, loadRecord, presentProof } from "./notary.js";
import { authorizeFreeTier, verifyStripeSessionAndMintKey, incrementStat, getStats, CORS_HEADERS, site } from "./payments.js";
import { buildAgentCard, buildMcpServerCard, buildLlmsTxt, buildOpenApiSpec } from "./protocols.js";
import { authorizePaidOnly, buildWellKnownX402, handlePaidMcpRequest, handleA2ARequest, handleMcpRequest } from "./discovery.js";
import { renderHomeHtml, renderProofHtml, renderNotFoundHtml, renderBadgeSvg, LOGO_SVG } from "./ui.js";

function jsonRes(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extraHeaders },
  });
}

function payRes(pr) {
  return new Response(JSON.stringify(pr.body, null, 2), { status: 402, headers: pr.headers });
}

async function readStampInput(request, url) {
  const out = { url: url.searchParams.get("url") || "", text: url.searchParams.get("text") || "", label: url.searchParams.get("label") || "" };
  if (request.method === "POST") {
    const ct = request.headers.get("content-type") || "";
    const raw = await request.text();
    if (raw.trim()) {
      if (ct.includes("application/x-www-form-urlencoded")) {
        const f = new URLSearchParams(raw);
        if (f.get("url")) out.url = f.get("url");
        if (f.get("text")) out.text = f.get("text");
        if (f.get("label")) out.label = f.get("label");
      } else {
        let b;
        try { b = JSON.parse(raw); } catch { return { bad: true }; }
        if (b && typeof b === "object") {
          if (b.url) out.url = String(b.url);
          if (b.text !== undefined && b.text !== null) out.text = typeof b.text === "string" ? b.text : JSON.stringify(b.text, null, 2);
          if (b.label) out.label = String(b.label);
          if (!out.text && b.content !== undefined) out.text = typeof b.content === "string" ? b.content : JSON.stringify(b.content, null, 2);
        }
      }
    }
  }
  return out;
}

async function readJsonBody(request) {
  const raw = await request.text();
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch { return null; }
}

async function doStamp(env, ctx, input, billing) {
  if (!input.url && !input.text) return jsonRes({ ok: false, error: "Provide either { url } or { text, label } (or ?url= / ?text=)." }, 400);
  const r = await notarize(env, input.url ? { url: input.url } : { text: input.text, label: input.label });
  if (!r.ok) return jsonRes({ ok: false, error: r.error }, r.status || 400);
  return jsonRes({ ...r.response, billing }, 200);
}

async function doDiff(env, body, billing) {
  const r = await diffProofs(env, body || {});
  if (!r.ok) return jsonRes({ ok: false, error: r.error }, r.status || 400);
  return jsonRes({ ...r.response, billing }, 200);
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const m = request.method;

    try {
      if (path === "/" && m === "GET") {
        ctx.waitUntil(incrementStat(env, "visits", 1));
        const stats = await getStats(env);
        return new Response(renderHomeHtml(env, stats), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
      }

      if (path === "/favicon.ico" || path === "/favicon.svg" || path === "/apple-touch-icon.png") {
        return new Response(LOGO_SVG, { status: 200, headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
      }

      if (path === "/robots.txt") {
        return new Response("User-agent: *\nAllow: /\nSitemap: " + site(env) + "/\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }

      if (path === "/api/health" || path === "/health") {
        let kid = null, signing = false;
        try { kid = (await getSigner(env)).kid; signing = true; } catch {}
        return jsonRes({
          ok: true,
          service: "proofstamp",
          version: "1.0.0",
          signing_configured: signing,
          signer_kid: kid,
          stripe_configured: Boolean(env.STRIPE_SECRET_KEY),
          kv_configured: Boolean(env.PROOFSTAMP_KV),
          x402_enabled: true,
          x402_price_usdc: 0.005,
          solana_pay_to: env.SOLANA_PAY_TO,
          free_daily_limit: parseInt(env.FREE_DAILY_LIMIT || "3", 10),
          timestamp: new Date().toISOString(),
        });
      }

      if (path === "/api/stats") return jsonRes({ ok: true, stats: await getStats(env) });

      if (path === "/.well-known/jwks.json" || path === "/jwks.json") {
        try {
          return jsonRes(await getJwks(env), 200, { "Cache-Control": "public, max-age=3600" });
        } catch {
          return jsonRes({ ok: false, error: "Signing key not configured." }, 503);
        }
      }

      if (path === "/.well-known/agent.json" || path === "/.well-known/agent-card.json") return jsonRes(buildAgentCard(env), 200, { "Cache-Control": "public, max-age=300" });
      if (path === "/.well-known/mcp.json" || path === "/.well-known/mcp/server-card.json") return jsonRes(buildMcpServerCard(env), 200, { "Cache-Control": "public, max-age=300" });
      if (path === "/llms.txt") return new Response(buildLlmsTxt(env), { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS_HEADERS, "Cache-Control": "public, max-age=300" } });
      if (path === "/openapi.json") return jsonRes(buildOpenApiSpec(env), 200, { "Cache-Control": "public, max-age=300" });
      if (path === "/.well-known/x402" || path === "/.well-known/x402.json") return jsonRes(buildWellKnownX402(env), 200, { "Cache-Control": "public, max-age=300" });

      // Notarize (free tier)
      if (path === "/api/stamp" && (m === "GET" || m === "POST")) {
        const input = await readStampInput(request, url);
        if (input.bad) return jsonRes({ ok: false, error: "Invalid JSON body." }, 400);
        if (!input.url && !input.text) return jsonRes({ ok: false, error: "Provide either { url } or { text, label } (or ?url= / ?text=)." }, 400);
        const auth = await authorizeFreeTier(request, env, "/api/stamp");
        if (!auth.authorized) return payRes(auth.paymentRequired);
        return doStamp(env, ctx, input, auth.billing);
      }

      // Diff (free tier)
      if (path === "/api/diff" && (m === "POST" || m === "GET")) {
        let body;
        if (m === "GET") {
          body = Object.fromEntries(["proof_id_a", "proof_id_b", "proof_id", "url", "text"].map((k) => [k, url.searchParams.get(k) || undefined]));
        } else {
          body = await readJsonBody(request);
          if (body === null) return jsonRes({ ok: false, error: "Invalid JSON body." }, 400);
        }
        const auth = await authorizeFreeTier(request, env, "/api/diff");
        if (!auth.authorized) return payRes(auth.paymentRequired);
        return doDiff(env, body, auth.billing);
      }

      // Direct-402 x402 stamp
      if (path === "/api/x402/stamp") {
        if (m !== "GET" && m !== "POST") return jsonRes({ ok: false, error: "Method not allowed" }, 405);
        const auth = await authorizePaidOnly(request, env, "stamp", m);
        if (!auth.authorized) return payRes(auth.paymentRequired);
        const input = await readStampInput(request, url);
        if (input.bad) return jsonRes({ ok: false, error: "Invalid JSON body." }, 400);
        return doStamp(env, ctx, input, auth.billing);
      }

      // Direct-402 x402 diff
      if (path === "/api/x402/diff") {
        if (m !== "POST" && m !== "GET") return jsonRes({ ok: false, error: "Method not allowed" }, 405);
        const auth = await authorizePaidOnly(request, env, "diff", m === "GET" ? "POST" : m);
        if (!auth.authorized) return payRes(auth.paymentRequired);
        let body;
        if (m === "GET") body = Object.fromEntries(["proof_id_a", "proof_id_b", "proof_id", "url", "text"].map((k) => [k, url.searchParams.get(k) || undefined]));
        else {
          body = await readJsonBody(request);
          if (body === null) return jsonRes({ ok: false, error: "Invalid JSON body." }, 400);
        }
        return doDiff(env, body, auth.billing);
      }

      // Verification (free)
      if (path === "/api/verify") {
        if (m === "GET") {
          const id = url.searchParams.get("id") || "";
          if (!id) return jsonRes({ ok: false, valid: false, error: "Provide ?id=<proof id>, or POST { receipt, signature_b64url }." }, 400);
          const v = await verifyById(env, id);
          return jsonRes(v.ok ? v.body : { ok: false, valid: false, error: v.error }, v.status);
        }
        if (m === "POST") {
          const body = await readJsonBody(request);
          if (body === null) return jsonRes({ ok: false, valid: false, error: "Invalid JSON body." }, 400);
          if (body.id && !body.receipt) {
            const v = await verifyById(env, body.id);
            return jsonRes(v.ok ? v.body : { ok: false, valid: false, error: v.error }, v.status);
          }
          const v = await verifySubmitted(env, body);
          return jsonRes(v.body, v.status);
        }
        return jsonRes({ ok: false, error: "Method not allowed" }, 405);
      }

      // Permanent proof page
      if (path.startsWith("/proof/") && m === "GET") {
        const id = path.slice(7);
        const rec = await loadRecord(env, id);
        if (!rec) {
          if (url.searchParams.get("format") === "json") return jsonRes({ ok: false, error: "Proof not found" }, 404);
          return new Response(renderNotFoundHtml(env, id), { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
        }
        if (url.searchParams.get("format") === "json") {
          const base = rec.kind === "proof" ? presentProof(env, rec) : { ok: true, id: rec.receipt.id, receipt: rec.receipt, signature_b64url: rec.signature_b64url, signed_payload: rec.signed_payload };
          return jsonRes({ ...base, canonical_text: rec.canonical_text }, 200, { "Cache-Control": "public, max-age=300" });
        }
        const sigOk = await verifyReceiptSignature(env, rec.receipt, rec.signature_b64url);
        return new Response(renderProofHtml(env, rec, { signature_valid: sigOk }), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
      }

      if (path === "/api/badge.svg" && m === "GET") {
        const id = url.searchParams.get("id") || "";
        const rec = id ? await loadRecord(env, id) : null;
        let valid = false;
        if (rec) valid = await verifyReceiptSignature(env, rec.receipt, rec.signature_b64url);
        return new Response(renderBadgeSvg(rec, valid), { status: 200, headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=600", ...CORS_HEADERS } });
      }

      // Stripe session -> API key
      if (path === "/api/verify-session" && (m === "GET" || m === "POST")) {
        let sid = url.searchParams.get("session_id") || "";
        if (m === "POST" && !sid) {
          const b = await readJsonBody(request);
          sid = b?.session_id || "";
        }
        const out = await verifyStripeSessionAndMintKey(env, sid);
        return jsonRes(out, out.ok ? 200 : 400);
      }

      // MCP
      if (path === "/mcp") {
        if (m === "GET") return jsonRes(buildMcpServerCard(env), 200);
        if (m === "POST") return handleMcpRequest(request, env);
        return jsonRes({ ok: false, error: "Method not allowed" }, 405);
      }
      if (path === "/paid/mcp" || path === "/mcp/paid" || path === "/paid") {
        if (m === "GET") return jsonRes({ ...buildMcpServerCard(env), name: "proofstamp-paid", endpoint: site(env) + path, pricing: { free_daily_limit: 0, x402_usdc_per_call: 0.005 } }, 200);
        if (m === "POST") return handlePaidMcpRequest(request, env);
        return jsonRes({ ok: false, error: "Method not allowed" }, 405);
      }

      // A2A
      if (path === "/a2a") {
        if (m === "GET") return jsonRes(buildAgentCard(env), 200);
        if (m === "POST") return handleA2ARequest(request, env, buildAgentCard);
        return jsonRes({ ok: false, error: "Method not allowed" }, 405);
      }

      return jsonRes({ ok: false, error: "Not found", docs: site(env) + "/llms.txt" }, 404);
    } catch (err) {
      return jsonRes({ ok: false, error: "Internal error: " + (err?.message || String(err)) }, 500);
    }
  },
};
