// ProofStamp payments: free tier (3/day per IP) + Stripe ps_live_ API keys + Solana x402 ($0.005 USDC).

import { sha256Hex } from "./crypto.js";

export const SOLANA_NETWORK = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const SOLANA_RPC_FALLBACK = "https://api.mainnet-beta.solana.com";
const SOLANA_SIG_RE = /^[1-9A-HJ-NP-Za-km-z]{70,95}$/;

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-API-Key, X-PAYMENT, PAYMENT-SIGNATURE, X-Solana-Tx, Mcp-Session-Id, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-Payment-Required, X-Price-USDC",
};

export function site(env) {
  return env.SITE_URL || "https://proofstamp.stunlist.com";
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function randomKey(prefix) {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "").replace(/\//g, "").replace(/=+$/g, "");
  return prefix + b64.slice(0, 32);
}

export async function incrementStat(env, field, delta = 1) {
  if (!env.PROOFSTAMP_KV) return;
  try {
    const cur = parseInt((await env.PROOFSTAMP_KV.get("stat:" + field)) || "0", 10) || 0;
    await env.PROOFSTAMP_KV.put("stat:" + field, String(cur + delta));
  } catch {}
}

export async function getStats(env) {
  const fields = ["visits", "stamps", "url_stamps", "text_stamps", "diffs", "changes_detected", "verifications", "mcp_calls", "a2a_calls", "x402_paid", "stripe_unlocks"];
  const vals = await Promise.all(
    fields.map(async (f) => {
      if (!env.PROOFSTAMP_KV) return 0;
      const v = await env.PROOFSTAMP_KV.get("stat:" + f);
      return parseInt(v || "0", 10) || 0;
    })
  );
  return Object.fromEntries(fields.map((f, i) => [f, vals[i]]));
}

export function stripePacks(env) {
  return {
    starter_1usd: { name: "ProofStamp Starter Pack", price_usd: 1, credits: 250, url: env.STRIPE_STARTER_URL || null },
    pro_5usd: { name: "ProofStamp Pro Pack", price_usd: 5, credits: 2000, url: env.STRIPE_PRO_URL || null },
  };
}

function payParams(env) {
  return {
    payTo: env.SOLANA_PAY_TO || "3B9w9iQrCn4LrmdmPqCttjms6DB1psZRPmA1aJre8SZS",
    asset: env.SOLANA_USDC_MINT || "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    amount: String(env.X402_PRICE_MICRO_USDC || "5000"),
  };
}

export function build402Payload(env, resourcePath = "/api/stamp", reason = "Free daily limit reached.") {
  const { payTo, asset, amount } = payParams(env);
  const paymentRequiredObj = {
    x402Version: 2,
    error: reason,
    resource: {
      url: site(env) + resourcePath,
      description: "ProofStamp cryptographic notarization and change-diff for web pages and documents ($0.005 USDC).",
      mimeType: "application/json",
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
      },
    ],
  };
  return {
    status: 402,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      "PAYMENT-REQUIRED": btoa(JSON.stringify(paymentRequiredObj)),
      "X-Payment-Required": "true",
      "X-Price-USDC": "0.005",
    },
    body: {
      ok: false,
      error: "payment_required",
      message: reason,
      price_usd: 0.005,
      ...paymentRequiredObj,
      x402: {
        version: 2,
        scheme: "exact",
        network: SOLANA_NETWORK,
        asset,
        payTo,
        maxAmountRequired: amount,
        amount_usdc: "0.005",
        facilitator: "https://facilitator.payai.network",
        how_to_pay: "Send 0.005 USDC (5000 micro-USDC) on Solana mainnet to payTo, then retry with header X-PAYMENT: <solana_tx_signature> (or PAYMENT-SIGNATURE / X-Solana-Tx).",
      },
      stripe_packs: stripePacks(env),
    },
  };
}

function extractSolanaSignature(headerVal) {
  if (!headerVal) return null;
  const raw = String(headerVal).trim();
  if (SOLANA_SIG_RE.test(raw)) return raw;
  const candidates = [raw];
  try { candidates.push(atob(raw)); } catch {}
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      const sig = parsed?.signature || parsed?.tx || parsed?.txHash || parsed?.payload?.signature || parsed?.payload?.transaction;
      if (typeof sig === "string" && SOLANA_SIG_RE.test(sig.trim())) return sig.trim();
    } catch {}
  }
  return null;
}

export async function verifySolanaX402Payment(env, paymentHeader) {
  const sig = extractSolanaSignature(paymentHeader);
  if (!sig) return { ok: false, reason: "Invalid X-PAYMENT / PAYMENT-SIGNATURE header: expected Solana transaction signature." };
  if (env.PROOFSTAMP_KV) {
    const used = await env.PROOFSTAMP_KV.get("tx:" + sig);
    if (used) return { ok: false, reason: "This Solana transaction signature has already been redeemed." };
  }
  const { payTo, asset: usdcMint, amount } = payParams(env);
  const minAmount = parseInt(amount, 10);
  const rpcUrl = env.SOLANA_RPC_URL && /^https:\/\//.test(env.SOLANA_RPC_URL) ? env.SOLANA_RPC_URL : SOLANA_RPC_FALLBACK;
  let rpcData;
  try {
    const r = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }] }),
      signal: AbortSignal.timeout(8000),
    });
    rpcData = await r.json();
  } catch (err) {
    return { ok: false, reason: "Failed to verify Solana transaction on RPC: " + (err?.message || String(err)) };
  }
  const tx = rpcData?.result;
  if (!tx) return { ok: false, reason: "Solana transaction not found or not yet confirmed." };
  if (tx.meta?.err) return { ok: false, reason: "Solana transaction failed on-chain." };
  const pre = tx.meta?.preTokenBalances || [];
  const post = tx.meta?.postTokenBalances || [];
  const preMap = new Map();
  for (const b of pre) {
    if (b.mint === usdcMint && b.owner === payTo) preMap.set(b.accountIndex, BigInt(b.uiTokenAmount?.amount || "0"));
  }
  let received = 0n;
  for (const b of post) {
    if (b.mint === usdcMint && b.owner === payTo) {
      const after = BigInt(b.uiTokenAmount?.amount || "0");
      const before = preMap.get(b.accountIndex) || 0n;
      if (after > before) received += after - before;
    }
  }
  if (received < BigInt(minAmount)) {
    return { ok: false, reason: "Insufficient USDC received: expected >= " + minAmount + " micro-USDC, saw " + received.toString() + "." };
  }
  if (env.PROOFSTAMP_KV) {
    await env.PROOFSTAMP_KV.put("tx:" + sig, JSON.stringify({ amount: received.toString(), redeemed_at: new Date().toISOString() }));
  }
  await incrementStat(env, "x402_paid", 1);
  return { ok: true, tx: sig, amount_micro_usdc: received.toString() };
}

export function paymentHeaderOf(request, extra = null) {
  return request.headers.get("payment-signature") || request.headers.get("x-payment") || request.headers.get("x-solana-tx") || extra;
}

export function apiKeyOf(request) {
  const authHeader = request.headers.get("authorization") || "";
  return authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : (request.headers.get("x-api-key") || "").trim();
}

// Returns { ok, billing } or { ok:false, reason }. null if no credential presented.
export async function tryPaidCredential(request, env, extraPayment = null) {
  const header = paymentHeaderOf(request, extraPayment);
  if (header) {
    const verified = await verifySolanaX402Payment(env, header);
    if (!verified.ok) return { ok: false, reason: verified.reason };
    return { ok: true, billing: { method: "x402", tx: verified.tx, price_usd: 0.005 } };
  }
  const apiKey = apiKeyOf(request);
  if (apiKey) {
    if (!env.PROOFSTAMP_KV) return { ok: false, reason: "Key store unavailable." };
    const raw = await env.PROOFSTAMP_KV.get("key:" + apiKey);
    if (!raw) return { ok: false, reason: "Invalid API key. Get an instant key ($1 for 250 proofs) or pay $0.005/call via x402." };
    const rec = JSON.parse(raw);
    if ((rec.credits || 0) <= 0) return { ok: false, reason: "API key credits exhausted (0 remaining). Top up or pay $0.005/call via x402." };
    rec.credits -= 1;
    rec.total_used = (rec.total_used || 0) + 1;
    rec.last_used_at = new Date().toISOString();
    await env.PROOFSTAMP_KV.put("key:" + apiKey, JSON.stringify(rec));
    return { ok: true, billing: { method: "api_key", pack: rec.pack, credits_remaining: rec.credits } };
  }
  return null;
}

export async function freeQuotaStatus(request, env) {
  const limit = parseInt(env.FREE_DAILY_LIMIT || "3", 10);
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const ipHash = (await sha256Hex(ip)).slice(0, 20);
  const key = "free:" + todayUtc() + ":" + ipHash;
  const used = env.PROOFSTAMP_KV ? parseInt((await env.PROOFSTAMP_KV.get(key)) || "0", 10) || 0 : 0;
  return { limit, key, used };
}

// Free-tier endpoints: x402 header, API key, or 3 free/day per IP.
export async function authorizeFreeTier(request, env, resourcePath) {
  const url = new URL(request.url);
  if (url.searchParams.get("preview402") === "1") {
    return { authorized: false, paymentRequired: build402Payload(env, resourcePath, "Preview of HTTP 402 Payment Required response.") };
  }
  const paid = await tryPaidCredential(request, env);
  if (paid) {
    if (!paid.ok) return { authorized: false, paymentRequired: build402Payload(env, resourcePath, paid.reason) };
    return { authorized: true, billing: paid.billing };
  }
  const q = await freeQuotaStatus(request, env);
  if (q.used >= q.limit) {
    return {
      authorized: false,
      paymentRequired: build402Payload(env, resourcePath, "Free daily limit reached (" + q.limit + " proofs/day). Pay $0.005 USDC via x402 or grab an instant $1 (250 proofs) / $5 (2,000 proofs) API key."),
    };
  }
  if (env.PROOFSTAMP_KV) await env.PROOFSTAMP_KV.put(q.key, String(q.used + 1), { expirationTtl: 93600 });
  return { authorized: true, billing: { method: "free_tier", free_used_today: q.used + 1, free_remaining_today: Math.max(0, q.limit - q.used - 1) } };
}

export async function verifyStripeSessionAndMintKey(env, sessionId) {
  if (!sessionId || !sessionId.startsWith("cs_")) return { ok: false, error: "Invalid Stripe session_id." };
  if (!env.STRIPE_SECRET_KEY) return { ok: false, error: "Stripe verification not configured." };
  if (env.PROOFSTAMP_KV) {
    const existing = await env.PROOFSTAMP_KV.get("session:" + sessionId);
    if (existing) {
      const parsed = JSON.parse(existing);
      const keyRecRaw = await env.PROOFSTAMP_KV.get("key:" + parsed.api_key);
      const keyRec = keyRecRaw ? JSON.parse(keyRecRaw) : null;
      return { ok: true, already_minted: true, api_key: parsed.api_key, pack: parsed.pack, credits_granted: parsed.credits_granted, credits_remaining: keyRec ? keyRec.credits : parsed.credits_granted };
    }
  }
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions/" + encodeURIComponent(sessionId), {
    headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY },
  });
  const session = await res.json();
  if (!res.ok) return { ok: false, error: session?.error?.message || "Could not verify checkout session." };
  if (session.payment_status !== "paid") return { ok: false, error: "Checkout session is not paid yet (status: " + session.payment_status + ")." };

  let pack = null;
  let credits = 0;
  if (env.STRIPE_STARTER_LINK_ID && session.payment_link === env.STRIPE_STARTER_LINK_ID) {
    pack = "starter";
    credits = 250;
  } else if (env.STRIPE_PRO_LINK_ID && session.payment_link === env.STRIPE_PRO_LINK_ID) {
    pack = "pro";
    credits = 2000;
  } else if (session.metadata?.app === "proofstamp") {
    pack = session.metadata?.pack || (session.amount_total >= 500 ? "pro" : "starter");
    credits = parseInt(session.metadata?.credits || (pack === "pro" ? "2000" : "250"), 10);
  } else {
    return { ok: false, error: "This checkout session does not belong to ProofStamp." };
  }

  const apiKey = randomKey("ps_live_");
  const now = new Date().toISOString();
  if (env.PROOFSTAMP_KV) {
    await env.PROOFSTAMP_KV.put("key:" + apiKey, JSON.stringify({ pack, credits, credits_granted: credits, total_used: 0, session_id: sessionId, created_at: now }));
    await env.PROOFSTAMP_KV.put("session:" + sessionId, JSON.stringify({ api_key: apiKey, pack, credits_granted: credits, created_at: now }));
  }
  await incrementStat(env, "stripe_unlocks", 1);
  return { ok: true, already_minted: false, api_key: apiKey, pack, credits_granted: credits, credits_remaining: credits };
}
