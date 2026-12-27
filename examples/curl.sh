#!/usr/bin/env bash
set -euo pipefail
B=https://proofstamp.stunlist.com
curl -s -X POST $B/api/stamp -H 'Content-Type: application/json' -d '{"text":"ProofStamp example","label":"demo"}'
curl -s "$B/api/stamp?url=https://example.com"
curl -si "$B/api/x402/stamp?url=https://example.com" | head -20   # HTTP 402 + PAYMENT-REQUIRED
curl -s -X POST $B/mcp -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
