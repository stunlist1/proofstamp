# ProofStamp — Cryptographic Web & Content Notary + Signed Change-Diff

[![ProofStamp](https://proofstamp.stunlist.com/api/badge.svg)](https://proofstamp.stunlist.com)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-stunlist1-proofstamp-741a5781/badge.svg)](https://www.tensorblock.co/mcp/servers/github-stunlist1-proofstamp-741a5781)


**Live App & API:** [https://proofstamp.stunlist.com](https://proofstamp.stunlist.com)  
**MCP Endpoint (Streamable HTTP):** `https://proofstamp.stunlist.com/mcp`  
**OpenAPI 3.1:** [openapi.json](https://proofstamp.stunlist.com/openapi.json) · **A2A Agent Card:** [agent.json](https://proofstamp.stunlist.com/.well-known/agent.json) · **Public key (JWKS):** [jwks.json](https://proofstamp.stunlist.com/.well-known/jwks.json) · **LLM Guide:** [llms.txt](https://proofstamp.stunlist.com/llms.txt)

Web pages, prices, terms of service, listings, and API responses change or disappear. AI agents and people who act on them need evidence of **what the content said and when**. ProofStamp freezes a tamper-proof, **Ed25519-signed** snapshot of any public URL, API response, contract, or text, and later produces a **signed change-diff** proving whether it changed. It is deterministic and uses no LLM, so every call is cheap.

## What it does

1. **Notarize a URL** — SSRF-safe fetch (blocks private, loopback, link-local, metadata, and DNS-rebinding hosts; redirects re-validated hop by hop), recording HTTP status, final URL, response headers, title, SHA-256 of the raw body and of the canonical extracted text, and a UTC timestamp.
2. **Notarize text** — contracts, JSON, prompts, agent outputs, and decision logs.
3. **Signed receipt** — canonical JSON receipt signed with Ed25519, stored immutably, with a permanent public certificate at `/proof/<id>` and an embeddable SVG badge.
4. **Change-diff** — compare two proofs, or re-fetch a live URL against an earlier proof. Returns a signed diff receipt: `changed`, lines added/removed, and sample hunks.
5. **Free verification** — `/api/verify` checks signatures; anyone can also verify offline with the public key at `/.well-known/jwks.json`.

## Quick REST example

```bash
# Notarize text
curl -s -X POST https://proofstamp.stunlist.com/api/stamp \
  -H "Content-Type: application/json" \
  -d '{"text":"Vendor agreement v2 accepted","label":"contract"}'

# Notarize a URL
curl -s "https://proofstamp.stunlist.com/api/stamp?url=https://example.com"

# Prove whether the page changed since a proof
curl -s -X POST https://proofstamp.stunlist.com/api/diff \
  -H "Content-Type: application/json" \
  -d '{"proof_id":"<id>","url":"https://example.com"}'

# Verify (free)
curl -s "https://proofstamp.stunlist.com/api/verify?id=<id>"
```

## Offline verification

`signature_b64url` is an Ed25519 signature over `signed_payload`, the canonical JSON of `receipt` (keys sorted recursively, no whitespace, UTF-8). Fetch the public key from `/.well-known/jwks.json` and verify with any Ed25519 library.

## Connect via MCP (Claude, Cursor, Windsurf)

```json
{
  "mcpServers": {
    "proofstamp": {
      "url": "https://proofstamp.stunlist.com/mcp"
    }
  }
}
```

### MCP Tools
- `proofstamp_notarize_url` — Ed25519-signed snapshot of a public URL.
- `proofstamp_notarize_text` — notarize raw text, contracts, JSON, or agent logs.
- `proofstamp_diff` — signed change-diff between proofs or against a live URL.
- `proofstamp_verify` — free verification by id or signed receipt.

## Agent Protocol Endpoints

- **A2A (Agent2Agent) JSON-RPC 2.0:** POST https://proofstamp.stunlist.com/a2a supports `message/send`, `tasks/send`, and `agent/authenticatedExtendedCard`. Agent card: https://proofstamp.stunlist.com/.well-known/agent.json (url points to /a2a).
- **Direct-pay x402:** GET/POST https://proofstamp.stunlist.com/api/x402/stamp and POST https://proofstamp.stunlist.com/api/x402/diff always answer HTTP 402 with an x402 v2 `PAYMENT-REQUIRED` header and a PayAI Bazaar discovery declaration until a valid `PAYMENT-SIGNATURE` / `X-PAYMENT` header or a paid `ps_live_` API key is sent. They never use the free daily proofs.
- **x402 discovery:** GET https://proofstamp.stunlist.com/.well-known/x402
- **Paid MCP:** POST https://proofstamp.stunlist.com/paid/mcp (alias /mcp/paid). Free-tier MCP stays at /mcp.

## Pricing

- Free: 3 proofs/diffs per day per IP. Verification is always free.
- x402: $0.005 USDC per call on Solana.
- Starter Pack: $1 for 250 proofs/diffs + instant `ps_live_` API key.
- Pro Pack: $5 for 2,000 proofs/diffs + instant `ps_live_` API key.

## Source layout

Cloudflare Worker in `src/`: `worker.js` (routing), `notary.js` (receipts, diffs, verification), `crypto.js` (Ed25519, canonical JSON), `fetch.js` (SSRF-safe fetch, canonical extraction), `payments.js` (free tier, Stripe keys, x402), `discovery.js` (direct-402, Bazaar, paid MCP, A2A), `protocols.js` (OpenAPI, cards, llms.txt), `ui.js` (web UI and certificates). Secrets (`PROOFSTAMP_SIGNING_JWK`, `STRIPE_SECRET_KEY`) are Cloudflare Worker secrets and are not in this repo.
