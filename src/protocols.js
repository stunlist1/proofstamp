// ProofStamp discovery documents: A2A agent card, MCP server card, llms.txt, OpenAPI 3.1.

import { site, SOLANA_NETWORK } from "./payments.js";
import { MCP_TOOLS } from "./discovery.js";

export function buildAgentCard(env) {
  const s = site(env);
  return {
    protocolVersion: "0.3.0",
    name: "ProofStamp",
    description: "Cryptographic web & content notary: Ed25519-signed, tamper-proof snapshots of any URL, API response, or document, plus signed change-diffs proving whether content changed. Zero LLM cost; proofs are publicly verifiable offline via /.well-known/jwks.json.",
    url: s + "/a2a",
    preferredTransport: "JSONRPC",
    version: "1.0.0",
    provider: { organization: "StunList", url: "https://stunlist.com" },
    documentationUrl: s + "/llms.txt",
    iconUrl: s + "/favicon.svg",
    capabilities: { streaming: false, pushNotifications: false, stateTransitionHistory: false },
    defaultInputModes: ["text/plain", "application/json"],
    defaultOutputModes: ["application/json", "text/plain"],
    skills: [
      { id: "proofstamp_notarize_url", name: "Notarize URL", description: "Freeze an Ed25519-signed snapshot of a public URL with SHA-256 hashes, timestamp, and permanent verification page.", tags: ["notary", "proof", "timestamp", "web"], examples: ["Stamp https://example.com"] },
      { id: "proofstamp_notarize_text", name: "Notarize text", description: "Notarize raw text, contracts, JSON, prompts, or agent decision logs.", tags: ["notary", "document", "contract"], examples: ["Notarize this agreement text"] },
      { id: "proofstamp_diff", name: "Signed change-diff", description: "Prove whether content changed between two proofs or between a proof and the live URL.", tags: ["diff", "change-detection", "audit"], examples: ["Did https://example.com change since proof Qm9x2pL0aZtR?"] },
      { id: "proofstamp_verify", name: "Verify proof (free)", description: "Verify any ProofStamp by id or signed receipt against the public Ed25519 key.", tags: ["verify", "signature"], examples: ["Verify proof Qm9x2pL0aZtR"] },
    ],
  };
}

export function buildMcpServerCard(env) {
  const s = site(env);
  return {
    name: "com.stunlist.hub/proofstamp",
    title: "ProofStamp",
    description: "Cryptographic web & content notarization and signed change-diff for AI agents and humans.",
    version: "1.0.0",
    websiteUrl: s + "/",
    transport: { type: "streamable-http", endpoint: s + "/mcp" },
    remotes: [{ type: "streamable-http", url: s + "/mcp" }],
    paid_remotes: [{ type: "streamable-http", url: s + "/paid/mcp" }],
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
    pricing: { free_daily_limit: parseInt(env.FREE_DAILY_LIMIT || "3", 10), x402_usdc_per_call: 0.005, network: SOLANA_NETWORK },
  };
}

export function buildLlmsTxt(env) {
  const s = site(env);
  return [
    "# ProofStamp",
    "",
    "> Cryptographic web & content notarization + signed change-diff for AI agents and humans. Freeze a tamper-proof, Ed25519-signed snapshot of any URL, API response, or document before it changes or disappears, then prove later whether it changed. Deterministic, zero LLM cost.",
    "",
    "## Why",
    "- Web pages, prices, terms, listings, and API responses change or vanish. Agents that act on them need evidence of what they saw and when.",
    "- Every proof is signed with Ed25519. Anyone can verify it offline with the public key at " + s + "/.well-known/jwks.json.",
    "",
    "## Endpoints",
    "- POST " + s + "/api/stamp  body {\"url\": \"https://example.com\"} or {\"text\": \"...\", \"label\": \"...\"}  (3 free/day per IP)",
    "- GET  " + s + "/api/stamp?url=https://example.com",
    "- POST " + s + "/api/diff   body {\"proof_id_a\": \"...\", \"proof_id_b\": \"...\"} or {\"proof_id\": \"...\", \"url\": \"https://example.com\"}",
    "- GET  " + s + "/api/verify?id=<id>   (free)  |  POST " + s + "/api/verify  body {\"receipt\": {...}, \"signature_b64url\": \"...\"}",
    "- GET  " + s + "/proof/<id>   permanent public proof page (?format=json for the signed record)",
    "- GET  " + s + "/api/badge.svg?id=<id>   embeddable SVG badge",
    "- GET  " + s + "/.well-known/jwks.json   Ed25519 public key",
    "",
    "## Pay-per-call (x402, $0.005 USDC on Solana)",
    "- GET/POST " + s + "/api/x402/stamp   always HTTP 402 until paid",
    "- POST " + s + "/api/x402/diff        always HTTP 402 until paid",
    "- GET  " + s + "/.well-known/x402",
    "- Pay: send 0.005 USDC to " + (env.SOLANA_PAY_TO || "3B9w9iQrCn4LrmdmPqCttjms6DB1psZRPmA1aJre8SZS") + " and retry with header PAYMENT-SIGNATURE (or X-PAYMENT) = Solana transaction signature. Or send a ps_live_ API key via X-API-Key / Authorization: Bearer.",
    "",
    "## Agent protocols",
    "- MCP (Streamable HTTP): POST " + s + "/mcp  tools: proofstamp_notarize_url, proofstamp_notarize_text, proofstamp_diff, proofstamp_verify",
    "- Paid MCP: POST " + s + "/paid/mcp (alias /mcp/paid)",
    "- A2A: POST " + s + "/a2a  (message/send, tasks/send, agent/authenticatedExtendedCard); card " + s + "/.well-known/agent.json",
    "- OpenAPI 3.1: " + s + "/openapi.json",
    "",
    "## Pricing",
    "- Free: 3 proofs/diffs per day per IP. Verification is always free.",
    "- x402: $0.005 USDC per call.",
    "- Stripe: $1 = 250 proofs, $5 = 2,000 proofs, instant ps_live_ API key.",
    "",
    "## Offline verification",
    "signature_b64url is an Ed25519 signature over signed_payload, which is the canonical JSON of receipt (keys sorted recursively, no whitespace, UTF-8).",
    "",
  ].join("\n");
}

const RECEIPT_SCHEMA = {
  type: "object",
  description: "Canonical signed notarization receipt.",
  properties: {
    id: { type: "string" },
    version: { type: "string" },
    type: { type: "string" },
    issued_at: { type: "string", format: "date-time" },
    subject_type: { type: "string", enum: ["url", "text"] },
    url: { type: ["string", "null"] },
    final_url: { type: ["string", "null"] },
    http_status: { type: ["integer", "null"] },
    title: { type: ["string", "null"] },
    content_sha256: { type: "string", description: "SHA-256 of the canonical extracted text." },
    raw_sha256: { type: "string", description: "SHA-256 of the raw response body (or raw text)." },
    excerpt: { type: "string" },
    byte_length: { type: "integer" },
    signer_kid: { type: "string" },
  },
};

const PROOF_RESPONSE = {
  type: "object",
  properties: {
    ok: { type: "boolean" },
    id: { type: "string" },
    receipt: { $ref: "#/components/schemas/Receipt" },
    signature_b64url: { type: "string" },
    signature_algorithm: { type: "string" },
    signed_payload: { type: "string" },
    proof_url: { type: "string" },
    badge_url: { type: "string" },
    jwks_url: { type: "string" },
    billing: { type: "object" },
  },
};

const DIFF_RESPONSE = {
  type: "object",
  properties: {
    ok: { type: "boolean" },
    id: { type: "string" },
    changed: { type: "boolean" },
    summary: { type: "string" },
    receipt: { type: "object" },
    signature_b64url: { type: "string" },
    diff_url: { type: "string" },
    jwks_url: { type: "string" },
    new_proof: { type: ["object", "null"] },
    billing: { type: "object" },
  },
};

const STAMP_INPUT = {
  type: "object",
  properties: {
    url: { type: "string", format: "uri", description: "Public URL to notarize", example: "https://example.com" },
    text: { type: "string", description: "Raw text/document to notarize instead of a URL" },
    label: { type: "string", description: "Optional label for text notarization" },
  },
};

const DIFF_INPUT = {
  type: "object",
  properties: {
    proof_id_a: { type: "string", description: "Earlier proof id" },
    proof_id_b: { type: "string", description: "Later proof id" },
    proof_id: { type: "string", description: "Baseline proof id" },
    url: { type: "string", format: "uri", description: "Live URL to re-fetch, notarize, and compare with proof_id", example: "https://example.com" },
    text: { type: "string", description: "Text to notarize and compare with proof_id" },
  },
};

const PAYMENT_INFO = { protocols: ["x402"], price: { mode: "fixed", currency: "USD", amount: "0.005" } };
const PAID_SECURITY = [{ x402Payment: [] }, { apiKeyAuth: [] }, { bearerAuth: [] }];

function jsonContent(schema) {
  return { "application/json": { schema } };
}

export function buildOpenApiSpec(env) {
  const s = site(env);
  const free402 = { "402": { description: "Free daily limit reached: x402 payment or API key required", content: jsonContent({ $ref: "#/components/schemas/PaymentRequired" }) } };
  return {
    openapi: "3.1.0",
    info: {
      title: "ProofStamp API",
      version: "1.0.0",
      summary: "Cryptographic web & content notarization and signed change-diff for AI agents and humans.",
      description: "ProofStamp freezes tamper-proof, Ed25519-signed snapshots of any URL, API response, or document and produces signed change-diffs proving whether content changed. Verification is free and can be done offline with the public key at /.well-known/jwks.json. 3 free proofs/day; $0.005 USDC per call via x402 on Solana; $1/$5 API key packs.",
      contact: { name: "ProofStamp", email: "f2qady89@mail.grokbot.com", url: s + "/" },
      license: { name: "Proprietary", url: s + "/" },
    },
    servers: [{ url: s }],
    externalDocs: { description: "LLM guide", url: s + "/llms.txt" },
    tags: [
      { name: "Notarize", description: "Create signed proofs" },
      { name: "Verify", description: "Free verification" },
      { name: "x402", description: "Direct pay-per-call endpoints" },
      { name: "Agents", description: "MCP and A2A protocols" },
    ],
    paths: {
      "/api/stamp": {
        post: {
          operationId: "stampPost",
          tags: ["Notarize"],
          summary: "Notarize a URL or text (3 free/day, then x402 or API key)",
          security: [],
          requestBody: { required: true, content: jsonContent(STAMP_INPUT) },
          responses: { "200": { description: "Signed proof", content: jsonContent(PROOF_RESPONSE) }, "400": { description: "Invalid input or blocked URL" }, ...free402 },
        },
        get: {
          operationId: "stampGet",
          tags: ["Notarize"],
          summary: "Notarize a URL or text via query parameters",
          security: [],
          parameters: [
            { name: "url", in: "query", required: false, schema: { type: "string", format: "uri" }, description: "Public URL to notarize", example: "https://example.com" },
            { name: "text", in: "query", required: false, schema: { type: "string" }, description: "Raw text to notarize" },
            { name: "label", in: "query", required: false, schema: { type: "string" }, description: "Optional label" },
          ],
          responses: { "200": { description: "Signed proof", content: jsonContent(PROOF_RESPONSE) }, "400": { description: "Invalid input or blocked URL" }, ...free402 },
        },
      },
      "/api/diff": {
        post: {
          operationId: "diffPost",
          tags: ["Notarize"],
          summary: "Signed change-diff between two proofs, or a proof and a live URL",
          security: [],
          requestBody: { required: true, content: jsonContent(DIFF_INPUT) },
          responses: { "200": { description: "Signed diff receipt", content: jsonContent(DIFF_RESPONSE) }, "400": { description: "Invalid input" }, "404": { description: "Proof not found" }, ...free402 },
        },
      },
      "/api/verify": {
        get: {
          operationId: "verifyGet",
          tags: ["Verify"],
          summary: "Verify a stored proof or diff by id (free)",
          security: [],
          parameters: [{ name: "id", in: "query", required: true, schema: { type: "string" }, description: "Proof or diff id" }],
          responses: { "200": { description: "Verification result" }, "404": { description: "Not found" } },
        },
        post: {
          operationId: "verifyPost",
          tags: ["Verify"],
          summary: "Verify a signed receipt JSON (free)",
          security: [],
          requestBody: { required: true, content: jsonContent({ type: "object", properties: { receipt: { $ref: "#/components/schemas/Receipt" }, signature_b64url: { type: "string" } }, required: ["receipt", "signature_b64url"] }) },
          responses: { "200": { description: "Verification result" }, "400": { description: "Invalid input" } },
        },
      },
      "/api/x402/stamp": {
        get: {
          operationId: "x402StampGet",
          tags: ["x402"],
          summary: "Pay-per-call notarization via x402 ($0.005 USDC on Solana). Always returns HTTP 402 until paid; does not use free daily proofs.",
          security: PAID_SECURITY,
          "x-payment-info": PAYMENT_INFO,
          parameters: [
            { name: "url", in: "query", required: false, schema: { type: "string", format: "uri" }, description: "Public URL to notarize", example: "https://example.com" },
            { name: "text", in: "query", required: false, schema: { type: "string" }, description: "Raw text to notarize" },
            { name: "label", in: "query", required: false, schema: { type: "string" }, description: "Optional label" },
          ],
          responses: {
            "200": { description: "Signed proof", content: jsonContent(PROOF_RESPONSE) },
            "402": { description: "Payment Required: x402 v2 PAYMENT-REQUIRED header with PayAI Bazaar discovery declaration", content: jsonContent({ $ref: "#/components/schemas/PaymentRequired" }) },
          },
        },
        post: {
          operationId: "x402StampPost",
          tags: ["x402"],
          summary: "Pay-per-call notarization of a URL or text via x402 ($0.005 USDC on Solana). Always returns HTTP 402 until paid.",
          security: PAID_SECURITY,
          "x-payment-info": PAYMENT_INFO,
          requestBody: { required: true, content: jsonContent(STAMP_INPUT) },
          responses: {
            "200": { description: "Signed proof", content: jsonContent(PROOF_RESPONSE) },
            "402": { description: "Payment Required: x402 v2 PAYMENT-REQUIRED header with PayAI Bazaar discovery declaration", content: jsonContent({ $ref: "#/components/schemas/PaymentRequired" }) },
          },
        },
      },
      "/api/x402/diff": {
        post: {
          operationId: "x402DiffPost",
          tags: ["x402"],
          summary: "Pay-per-call signed change-diff via x402 ($0.005 USDC on Solana). Always returns HTTP 402 until paid.",
          security: PAID_SECURITY,
          "x-payment-info": PAYMENT_INFO,
          requestBody: { required: true, content: jsonContent(DIFF_INPUT) },
          responses: {
            "200": { description: "Signed diff receipt", content: jsonContent(DIFF_RESPONSE) },
            "402": { description: "Payment Required: x402 v2 PAYMENT-REQUIRED header with PayAI Bazaar discovery declaration", content: jsonContent({ $ref: "#/components/schemas/PaymentRequired" }) },
          },
        },
      },
      "/proof/{id}": {
        get: {
          operationId: "proofPage",
          tags: ["Verify"],
          summary: "Permanent public proof page (HTML) or signed record (?format=json)",
          security: [],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "format", in: "query", required: false, schema: { type: "string", enum: ["json"] } },
          ],
          responses: { "200": { description: "Proof certificate" }, "404": { description: "Not found" } },
        },
      },
      "/api/badge.svg": {
        get: {
          operationId: "badge",
          tags: ["Verify"],
          summary: "Embeddable SVG badge for a proof",
          security: [],
          parameters: [{ name: "id", in: "query", required: false, schema: { type: "string" } }],
          responses: { "200": { description: "SVG image", content: { "image/svg+xml": { schema: { type: "string" } } } } },
        },
      },
      "/.well-known/jwks.json": {
        get: { operationId: "jwks", tags: ["Verify"], summary: "Ed25519 public key (JWK set) for offline verification", security: [], responses: { "200": { description: "JWKS" } } },
      },
      "/.well-known/x402": {
        get: { operationId: "x402Discovery", tags: ["x402"], summary: "x402 discovery document listing paid resources", security: [], responses: { "200": { description: "Discovery JSON" } } },
      },
      "/api/health": { get: { operationId: "health", summary: "Health check", security: [], responses: { "200": { description: "OK" } } } },
      "/api/stats": { get: { operationId: "stats", summary: "Live usage counters", security: [], responses: { "200": { description: "Stats JSON" } } } },
      "/api/verify-session": {
        post: {
          operationId: "verifySession",
          summary: "Exchange a paid Stripe Checkout session_id for an instant ps_live_ API key",
          security: [],
          requestBody: { required: false, content: jsonContent({ type: "object", properties: { session_id: { type: "string" } } }) },
          responses: { "200": { description: "API key" }, "400": { description: "Invalid or unpaid session" } },
        },
      },
      "/mcp": {
        post: {
          operationId: "mcpEndpoint",
          tags: ["Agents"],
          summary: "MCP Streamable HTTP endpoint (JSON-RPC 2.0)",
          security: [],
          requestBody: { required: true, content: jsonContent({ type: "object", properties: { jsonrpc: { type: "string" }, id: {}, method: { type: "string" }, params: { type: "object" } } }) },
          responses: { "200": { description: "JSON-RPC 2.0 response" }, "402": { description: "Payment required after free daily proofs" } },
        },
      },
      "/paid/mcp": {
        post: { operationId: "paidMcpEndpoint", tags: ["Agents"], summary: "Paid MCP endpoint: every tools/call (except verify) requires $0.005 USDC via x402 or a paid API key", security: PAID_SECURITY, "x-payment-info": PAYMENT_INFO, responses: { "200": { description: "JSON-RPC 2.0 response" }, "402": { description: "Payment Required" } } },
      },
      "/a2a": {
        post: {
          operationId: "a2aEndpoint",
          tags: ["Agents"],
          summary: "A2A JSON-RPC 2.0 endpoint (message/send, tasks/send, agent/authenticatedExtendedCard)",
          security: [],
          requestBody: { required: true, content: jsonContent({ type: "object", properties: { jsonrpc: { type: "string" }, id: {}, method: { type: "string" }, params: { type: "object" } } }) },
          responses: { "200": { description: "A2A JSON-RPC response with a completed Task" }, "402": { description: "Payment required after free daily proofs" } },
        },
      },
      "/.well-known/agent.json": { get: { operationId: "agentCard", tags: ["Agents"], summary: "A2A agent card", security: [], responses: { "200": { description: "Agent card" } } } },
    },
    components: {
      securitySchemes: {
        x402Payment: { type: "apiKey", in: "header", name: "PAYMENT-SIGNATURE", description: "x402 payment: Solana USDC transaction signature (or base64 x402 payment payload). X-PAYMENT is also accepted." },
        apiKeyAuth: { type: "apiKey", in: "header", name: "X-API-Key" },
        bearerAuth: { type: "http", scheme: "bearer" },
      },
      schemas: {
        Receipt: RECEIPT_SCHEMA,
        PaymentRequired: {
          type: "object",
          required: ["x402Version", "accepts"],
          properties: {
            x402Version: { type: "integer" },
            error: { type: "string" },
            resource: { type: "object" },
            accepts: { type: "array", items: { type: "object" } },
            extensions: { type: "object" },
          },
        },
      },
    },
    "x-discovery": {
      x402: s + "/.well-known/x402",
      jwks: s + "/.well-known/jwks.json",
      paidResources: [s + "/api/x402/stamp", s + "/api/x402/diff"],
    },
  };
}
