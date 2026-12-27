// ProofStamp: direct-402 x402 endpoints with PayAI Bazaar discovery, paid MCP, A2A JSON-RPC.

import { tryPaidCredential, build402Payload, stripePacks, site, incrementStat, authorizeFreeTier, SOLANA_NETWORK, CORS_HEADERS } from "./payments.js";
import { notarize, diffProofs, verifyById, verifySubmitted } from "./notary.js";

export const MCP_TOOLS = [
  {
    name: "proofstamp_notarize_url",
    description: "Create a tamper-proof, Ed25519-signed ProofStamp of a public URL: SSRF-safe fetch, SHA-256 of raw body and canonical text, timestamp, permanent verification page /proof/<id>. Use it to prove what a page, price, policy, or API response said at a moment in time.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", format: "uri", description: "Public http/https URL to notarize.", examples: ["https://example.com"] } },
      required: ["url"],
    },
  },
  {
    name: "proofstamp_notarize_text",
    description: "Notarize raw text, a contract, JSON, prompt, or agent output/decision log. Returns an Ed25519-signed receipt with SHA-256 hashes and a permanent public verification link.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "Raw text or document content to notarize.", examples: ["Agreement: deliverable accepted on 2026-12-26."] },
        label: { type: "string", description: "Optional human-readable label for the document." },
      },
      required: ["text"],
    },
  },
  {
    name: "proofstamp_diff",
    description: "Cryptographically prove whether content changed. Compare two proofs ({proof_id_a, proof_id_b}) or re-fetch a live URL against an earlier proof ({proof_id, url}). Returns a signed diff receipt: changed true/false, added/removed line counts, and sample diff hunks.",
    inputSchema: {
      type: "object",
      properties: {
        proof_id_a: { type: "string", description: "Earlier proof id." },
        proof_id_b: { type: "string", description: "Later proof id." },
        proof_id: { type: "string", description: "Baseline proof id to compare a live URL against." },
        url: { type: "string", format: "uri", description: "Live URL to re-fetch, notarize, and compare with proof_id." },
      },
    },
  },
  {
    name: "proofstamp_verify",
    description: "Free: verify a ProofStamp by id, or verify a signed receipt JSON offline-equivalent against the Ed25519 public key. Returns valid true/false and the receipt.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Proof or diff id to verify." },
        receipt: { type: "object", description: "Signed receipt object to verify." },
        signature_b64url: { type: "string", description: "Ed25519 signature (base64url) of the receipt." },
      },
    },
  },
];

const PROOF_OUTPUT_EXAMPLE = {
  ok: true,
  id: "Qm9x2pL0aZtR",
  receipt: {
    id: "Qm9x2pL0aZtR",
    version: "1.0.0",
    type: "proofstamp.notarization",
    issued_at: "2026-12-26T23:00:00.000Z",
    subject_type: "url",
    url: "https://example.com/",
    final_url: "https://example.com/",
    http_status: 200,
    title: "Example Domain",
    content_sha256: "0f3c...e91a",
    raw_sha256: "ea8f...2b7c",
    excerpt: "Example Domain This domain is for use in illustrative examples in documents.",
    byte_length: 1256,
    signer_kid: "k1...",
  },
  signature_b64url: "MEUCIQ...",
  signature_algorithm: "Ed25519",
  proof_url: "https://proofstamp.stunlist.com/proof/Qm9x2pL0aZtR",
  badge_url: "https://proofstamp.stunlist.com/api/badge.svg?id=Qm9x2pL0aZtR",
  jwks_url: "https://proofstamp.stunlist.com/.well-known/jwks.json",
};

const DIFF_OUTPUT_EXAMPLE = {
  ok: true,
  id: "dF3kL9sQ2wEr",
  changed: true,
  summary: "Content changed: 3 line(s) added, 1 line(s) removed since proof Qm9x2pL0aZtR.",
  receipt: { id: "dF3kL9sQ2wEr", type: "proofstamp.diff", changed: true, lines_added: 3, lines_removed: 1, proof_id_a: "Qm9x2pL0aZtR", proof_id_b: "Zt8y1Mn4pQrS" },
  signature_b64url: "MEUCIQ...",
  diff_url: "https://proofstamp.stunlist.com/proof/dF3kL9sQ2wEr",
  jwks_url: "https://proofstamp.stunlist.com/.well-known/jwks.json",
};

export function bazaarExtension(kind, method) {
  let input, bodyProps, queryProps;
  if (kind === "stamp") {
    if (method === "POST") {
      input = { type: "http", method: "POST", bodyType: "json", body: { url: "https://example.com" } };
      bodyProps = {
        bodyType: { type: "string", const: "json" },
        body: {
          type: "object",
          properties: {
            url: { type: "string", format: "uri", description: "Public http(s) URL to notarize." },
            text: { type: "string", description: "Raw text/document to notarize instead of a URL." },
            label: { type: "string", description: "Optional label for text notarization." },
          },
        },
      };
    } else {
      input = { type: "http", method: "GET", queryParams: { url: "https://example.com" } };
      queryProps = {
        queryParams: {
          type: "object",
          properties: {
            url: { type: "string", format: "uri", description: "Public http(s) URL to notarize." },
            text: { type: "string", description: "Raw text to notarize instead of a URL." },
            label: { type: "string", description: "Optional label for text notarization." },
          },
        },
      };
    }
  } else {
    input = { type: "http", method: "POST", bodyType: "json", body: { proof_id: "Qm9x2pL0aZtR", url: "https://example.com" } };
    bodyProps = {
      bodyType: { type: "string", const: "json" },
      body: {
        type: "object",
        properties: {
          proof_id_a: { type: "string", description: "Earlier proof id." },
          proof_id_b: { type: "string", description: "Later proof id." },
          proof_id: { type: "string", description: "Baseline proof id." },
          url: { type: "string", format: "uri", description: "Live URL to re-fetch and compare against proof_id." },
        },
      },
    };
  }
  const isPost = method === "POST";
  return {
    info: { input, output: { type: "json", example: kind === "stamp" ? PROOF_OUTPUT_EXAMPLE : DIFF_OUTPUT_EXAMPLE } },
    schema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      required: ["input"],
      properties: {
        input: {
          type: "object",
          required: isPost ? ["type", "method", "bodyType", "body"] : ["type", "method"],
          properties: {
            type: { type: "string", const: "http" },
            method: { type: "string", enum: [method] },
            ...(isPost ? bodyProps : queryProps),
          },
          additionalProperties: false,
        },
        output: {
          type: "object",
          required: ["type"],
          properties: { type: { type: "string" }, example: { type: "object" } },
        },
      },
    },
  };
}

export function buildDirect402(env, kind = "stamp", method = "GET", error = "PAYMENT-SIGNATURE header is required", resourcePath = null) {
  const path = resourcePath || (kind === "stamp" ? "/api/x402/stamp" : "/api/x402/diff");
  const base = build402Payload(env, path, "Payment required: " + path + " is pay-per-call ($0.005 USDC via x402, or a paid ps_live_ API key). It does not use the free daily proofs.");
  const payTo = env.SOLANA_PAY_TO || "3B9w9iQrCn4LrmdmPqCttjms6DB1psZRPmA1aJre8SZS";
  const asset = env.SOLANA_USDC_MINT || "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const amount = String(env.X402_PRICE_MICRO_USDC || "5000");
  const ext = bazaarExtension(kind, method === "POST" ? "POST" : "GET");
  const challenge = {
    x402Version: 2,
    error,
    resource: {
      url: site(env) + path,
      description:
        kind === "stamp"
          ? "ProofStamp: Ed25519-signed cryptographic notarization of a URL or document ($0.005 USDC)."
          : "ProofStamp: signed cryptographic change-diff between proofs or against a live URL ($0.005 USDC).",
      mimeType: "application/json",
      serviceName: "ProofStamp",
      tags: ["notary", "cryptography", "proof", "timestamp", "change-detection", "x402"],
    },
    accepts: [
      {
        scheme: "exact",
        network: SOLANA_NETWORK,
        asset,
        amount,
        maxAmountRequired: amount,
        payTo,
        maxTimeoutSeconds: 120,
        extra: { name: "USDC", decimals: 6, priceUsd: 0.005 },
        outputSchema: { input: ext.info.input, output: ext.info.output },
      },
    ],
    extensions: { bazaar: ext },
  };
  const body = {
    ...challenge,
    ok: false,
    error_code: "payment_required",
    message: base.body.message,
    price_usd: 0.005,
    x402: base.body.x402,
    stripe_packs: stripePacks(env),
  };
  return {
    status: 402,
    headers: { ...base.headers, "PAYMENT-REQUIRED": btoa(JSON.stringify(challenge)) },
    body,
  };
}

// Paid-only authorization: x402 payment header or paid API key. Never touches the free daily quota.
export async function authorizePaidOnly(request, env, kind, method = "GET", extraPayment = null, resourcePath = null) {
  const paid = await tryPaidCredential(request, env, extraPayment);
  if (paid) {
    if (!paid.ok) return { authorized: false, paymentRequired: buildDirect402(env, kind, method, paid.reason, resourcePath) };
    return { authorized: true, billing: paid.billing };
  }
  return { authorized: false, paymentRequired: buildDirect402(env, kind, method, undefined, resourcePath) };
}

export function buildWellKnownX402(env) {
  const s = site(env);
  const item = (p, methods, desc) => ({
    resource: s + p,
    type: "http",
    methods,
    description: desc,
    price: "$0.005",
    network: SOLANA_NETWORK,
    asset: env.SOLANA_USDC_MINT,
    payTo: env.SOLANA_PAY_TO,
  });
  return {
    version: 1,
    x402Version: 2,
    name: "ProofStamp",
    description: "Pay-per-call cryptographic notarization and signed change-diff for web pages and documents. $0.005 USDC per call on Solana.",
    resources: [s + "/api/x402/stamp", s + "/api/x402/diff"],
    items: [
      item("/api/x402/stamp", ["GET", "POST"], "Ed25519-signed notarization of a URL or text."),
      item("/api/x402/diff", ["POST"], "Signed change-diff between two proofs or a proof and a live URL."),
    ],
    payTo: env.SOLANA_PAY_TO,
    docs: s + "/llms.txt",
    openapi: s + "/openapi.json",
  };
}

// Run a tool. charge=false for free verify.
export async function runTool(toolName, args, env) {
  args = args || {};
  if (toolName === "proofstamp_notarize_url") {
    if (!args.url) return { ok: false, status: 400, error: "Missing argument: url" };
    const r = await notarize(env, { url: String(args.url) });
    return r.ok ? { ok: true, result: r.response } : r;
  }
  if (toolName === "proofstamp_notarize_text") {
    if (args.text === undefined || args.text === null || args.text === "") return { ok: false, status: 400, error: "Missing argument: text" };
    const r = await notarize(env, { text: args.text, label: args.label });
    return r.ok ? { ok: true, result: r.response } : r;
  }
  if (toolName === "proofstamp_diff") {
    const r = await diffProofs(env, args);
    return r.ok ? { ok: true, result: r.response } : r;
  }
  if (toolName === "proofstamp_verify") {
    if (args.id) {
      const v = await verifyById(env, args.id);
      return v.ok ? { ok: true, result: v.body } : { ok: false, status: v.status, error: v.error, result: { valid: false, error: v.error } };
    }
    if (args.receipt) {
      const v = await verifySubmitted(env, args);
      return { ok: v.ok, status: v.status, result: v.body };
    }
    return { ok: false, status: 400, error: "Provide id, or receipt + signature_b64url." };
  }
  return { ok: false, status: 400, error: "Unknown tool: " + toolName };
}

export function rpc(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...headers },
  });
}

// Free MCP endpoint: tools/call for notarize/diff uses free quota / API key / x402; verify is always free.
export async function handleMcpRequest(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return rpc({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON" } }, 400);
  }
  const messages = Array.isArray(body) ? body : [body];
  const responses = [];
  for (const msg of messages) {
    const r = await handleOneMcp(msg, request, env, false);
    if (r) responses.push(r);
  }
  if (!responses.length) return new Response(null, { status: 202, headers: CORS_HEADERS });
  const paymentResp = responses.find((r) => r.__402);
  if (Array.isArray(body)) return rpc(responses.map((r) => r.body), 200);
  if (paymentResp) return rpc(paymentResp.body, 402, paymentResp.headers);
  return rpc(responses[0].body, responses[0].status || 200);
}

async function handleOneMcp(body, request, env, paid) {
  const id = body?.id ?? null;
  const method = body?.method;
  const params = body?.params || {};
  if (typeof method === "string" && method.startsWith("notifications/")) return null;
  if (method === "initialized") return null;
  if (method === "initialize") {
    await incrementStat(env, "mcp_calls", 1);
    return {
      body: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion && /^202\d-\d\d-\d\d$/.test(params.protocolVersion) ? params.protocolVersion : "2025-03-26",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: paid ? "proofstamp-paid" : "proofstamp", version: "1.0.0", title: paid ? "ProofStamp Paid (x402) MCP" : "ProofStamp — Cryptographic Web & Content Notary" },
          instructions: paid
            ? "Paid x402 endpoint: every tools/call (except proofstamp_verify) costs $0.005 USDC on Solana or uses a paid ps_live_ API key. Free daily proofs are available at /mcp."
            : "Use proofstamp_notarize_url / proofstamp_notarize_text to freeze a tamper-proof, Ed25519-signed snapshot; proofstamp_diff to prove whether content changed; proofstamp_verify (free) to check any proof. 3 free calls/day; $0.005 USDC/call via x402 or $1/$5 instant API key packs.",
        },
      },
    };
  }
  if (method === "tools/list") {
    await incrementStat(env, "mcp_calls", 1);
    return { body: { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } } };
  }
  if (method === "ping") return { body: { jsonrpc: "2.0", id, result: {} } };
  if (method === "resources/list") return { body: { jsonrpc: "2.0", id, result: { resources: [] } } };
  if (method === "prompts/list") return { body: { jsonrpc: "2.0", id, result: { prompts: [] } } };
  if (method === "tools/call") {
    await incrementStat(env, "mcp_calls", 1);
    const toolName = params?.name;
    const args = params?.arguments || {};
    if (!MCP_TOOLS.some((t) => t.name === toolName)) {
      return { body: { jsonrpc: "2.0", id, error: { code: -32602, message: "Unknown tool: " + toolName } } };
    }
    let billing = { method: "free", note: "Verification is always free." };
    if (toolName !== "proofstamp_verify") {
      if (paid) {
        let metaPayment = null;
        const mp = params?._meta?.["x402/payment"];
        if (mp) metaPayment = typeof mp === "string" ? mp : btoa(JSON.stringify(mp));
        const auth = await authorizePaidOnly(request, env, "stamp", "GET", metaPayment, new URL(request.url).pathname);
        if (!auth.authorized) {
          const pr = auth.paymentRequired;
          const challenge = JSON.parse(atob(pr.headers["PAYMENT-REQUIRED"]));
          return {
            __402: true,
            headers: pr.headers,
            body: {
              jsonrpc: "2.0",
              id,
              result: { isError: true, content: [{ type: "text", text: JSON.stringify(challenge) }], structuredContent: challenge, _meta: { "x402/error": challenge } },
            },
          };
        }
        billing = auth.billing;
      } else {
        const auth = await authorizeFreeTier(request, env, "/mcp");
        if (!auth.authorized) {
          const pr = auth.paymentRequired;
          return { __402: true, headers: pr.headers, body: { jsonrpc: "2.0", id, error: { code: -32000, message: "Payment required", data: pr.body } } };
        }
        billing = auth.billing;
      }
    }
    const out = await runTool(toolName, args, env);
    const result = out.ok ? { ...out.result, ...(toolName !== "proofstamp_verify" ? { billing } : {}) } : { ok: false, error: out.error };
    return {
      body: {
        jsonrpc: "2.0",
        id,
        result: { isError: !out.ok, content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result },
      },
    };
  }
  return { body: { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + method } } };
}

export async function handlePaidMcpRequest(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return rpc({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON" } }, 400);
  }
  if (Array.isArray(body)) return rpc({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch requests are not supported on the paid endpoint." } }, 400);
  const r = await handleOneMcp(body, request, env, true);
  if (!r) return new Response(null, { status: 202, headers: CORS_HEADERS });
  if (r.__402) return rpc(r.body, 402, r.headers);
  return rpc(r.body, 200);
}

// ---------------- A2A ----------------

function extractA2AInput(message) {
  const parts = Array.isArray(message?.parts) ? message.parts : [];
  const texts = [];
  let data = null;
  for (const p of parts) {
    if (!p || typeof p !== "object") continue;
    if (typeof p.text === "string") texts.push(p.text);
    if (p.data && typeof p.data === "object") data = { ...(data || {}), ...p.data };
  }
  const text = texts.join("\n").trim();
  const out = { ...(data || {}) };
  const skillHint = String(message?.metadata?.skill || message?.metadata?.skillId || data?.skill || "");
  const all = skillHint + " " + text;
  if (!out.url && !out.text && !out.id && !out.proof_id && !out.proof_id_a && text) {
    const wantsVerify = /verify/i.test(skillHint) || /^verify\b/i.test(text);
    const wantsDiff = /diff|change/i.test(skillHint) || /\b(diff|changed?)\b/i.test(text);
    const ids = text.match(/\b[A-Za-z0-9_-]{12}\b/g) || [];
    const m = text.match(/https?:\/\/[^\s"'<>]+/i);
    if (wantsVerify) {
      const pm = text.match(/proof\/([A-Za-z0-9_-]{6,64})/);
      out.id = pm ? pm[1] : ids[0] || "";
    } else if (wantsDiff) {
      if (ids.length >= 2) { out.proof_id_a = ids[0]; out.proof_id_b = ids[1]; }
      else if (ids.length === 1) { out.proof_id = ids[0]; if (m) out.url = m[0]; }
    } else if (m && text.replace(m[0], "").replace(/^(please\s+)?(stamp|notarize|proof|record|snapshot)\s*/i, "").trim().length < 12) {
      out.url = m[0];
    } else {
      out.text = text;
    }
  }
  out.__skill = skillHint || all;
  return out;
}

function a2aError(id, code, message, data) {
  return rpc({ jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } });
}

export async function handleA2ARequest(request, env, buildAgentCard) {
  let body;
  try {
    body = await request.json();
  } catch {
    return rpc({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON" } }, 400);
  }
  const id = body?.id ?? null;
  const method = body?.method;
  const params = body?.params || {};
  await incrementStat(env, "a2a_calls", 1);

  if (method === "agent/authenticatedExtendedCard" || method === "agent/getAuthenticatedExtendedCard") {
    return rpc({ jsonrpc: "2.0", id, result: buildAgentCard(env) });
  }

  if (method === "message/send" || method === "tasks/send" || method === "SendMessage") {
    const message = params.message || {};
    const input = extractA2AInput(message);
    let tool;
    if (input.proof_id_a || input.proof_id_b || (input.proof_id && (input.url || input.text))) tool = "proofstamp_diff";
    else if (input.id || (input.receipt && !input.text)) tool = "proofstamp_verify";
    else if (input.url) tool = "proofstamp_notarize_url";
    else if (input.text) tool = "proofstamp_notarize_text";
    else return a2aError(id, -32602, "Invalid params: include a text part with a URL, text, or proof id, or a data part with { url }, { text }, { proof_id, url }, { proof_id_a, proof_id_b }, or { id }.");

    let billing = { method: "free" };
    if (tool !== "proofstamp_verify") {
      const auth = await authorizeFreeTier(request, env, "/a2a");
      if (!auth.authorized) {
        const pr = auth.paymentRequired;
        return rpc({ jsonrpc: "2.0", id, error: { code: -32000, message: "Payment required", data: pr.body } }, 402, pr.headers);
      }
      billing = auth.billing;
    }
    const out = await runTool(tool, input, env);
    const result = out.ok ? { ...out.result, billing } : { ok: false, error: out.error };
    const taskId = params.id || message.taskId || crypto.randomUUID();
    const contextId = message.contextId || params.sessionId || crypto.randomUUID();
    const now = new Date().toISOString();
    let summary;
    if (!out.ok) summary = "ProofStamp " + tool + " failed: " + out.error;
    else if (tool === "proofstamp_diff") summary = "ProofStamp diff " + result.id + ": " + result.summary + " Proof: " + result.diff_url;
    else if (tool === "proofstamp_verify") summary = "ProofStamp verification: valid=" + result.valid + (result.id ? " for " + result.id : "") + ".";
    else summary = "ProofStamp notarized " + (result.receipt.subject_type === "url" ? result.receipt.final_url : "text") + " at " + result.receipt.issued_at + ". SHA-256 " + result.receipt.content_sha256 + ". Proof: " + result.proof_url;
    const agentMessage = { kind: "message", role: "agent", messageId: crypto.randomUUID(), taskId, contextId, parts: [{ kind: "text", text: summary }] };
    const task = {
      kind: "task",
      id: taskId,
      contextId,
      status: { state: out.ok ? "completed" : "failed", message: agentMessage, timestamp: now },
      artifacts: [{ artifactId: crypto.randomUUID(), name: "proofstamp_result", description: "ProofStamp result (" + tool + ")", parts: [{ kind: "text", text: summary }, { kind: "data", data: result }] }],
      history: [message, agentMessage].filter((m) => m && Object.keys(m).length),
      metadata: { skill: tool },
    };
    return rpc({ jsonrpc: "2.0", id, result: task });
  }

  if (method === "tasks/get") {
    return a2aError(id, -32001, "ProofStamp completes tasks synchronously in the send response; task history is not retained. Verify proofs at /api/verify?id=<id>.");
  }
  if (method === "tasks/cancel" || method === "message/stream" || method === "tasks/sendSubscribe" || method === "tasks/resubscribe") {
    return a2aError(id, -32004, "ProofStamp completes tasks synchronously; streaming and cancellation are not supported.");
  }
  return a2aError(id, -32601, "Method not found: " + method);
}
