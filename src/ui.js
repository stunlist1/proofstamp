// ProofStamp HTML UI, proof certificate pages, badges, favicon.

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const STYLE = `
:root{--bg:#0b1020;--card:#131a30;--line:#243056;--txt:#e8ecf8;--mut:#9aa6c7;--acc:#6ee7b7;--acc2:#60a5fa;--bad:#f87171}
*{box-sizing:border-box}body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:radial-gradient(1200px 600px at 20% -10%,#1b2a55 0,transparent 60%),var(--bg);color:var(--txt);line-height:1.5}
a{color:var(--acc2)}code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.wrap{max-width:1040px;margin:0 auto;padding:20px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:22px;text-decoration:none;color:var(--txt)}
.brand svg{width:34px;height:34px}
nav a{margin-left:14px;text-decoration:none;color:var(--mut);font-size:14px}
.hero{padding:36px 0 10px}.hero h1{font-size:clamp(28px,5vw,46px);line-height:1.1;margin:0 0 12px}
.hero p{color:var(--mut);font-size:18px;max-width:760px;margin:0}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;margin:18px 0}
.tabs{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}
.tab{background:#0e1530;border:1px solid var(--line);color:var(--mut);padding:8px 14px;border-radius:999px;cursor:pointer;font-size:14px}
.tab.on{color:#04120c;background:var(--acc);border-color:var(--acc);font-weight:700}
.row{display:flex;gap:10px;flex-wrap:wrap}
input,textarea{flex:1;min-width:220px;background:#0a0f22;border:1px solid var(--line);color:var(--txt);border-radius:10px;padding:12px 14px;font-size:16px}
textarea{min-height:120px;width:100%;font-family:ui-monospace,Menlo,monospace;font-size:14px}
button.primary{background:var(--acc);color:#04120c;border:0;border-radius:10px;padding:12px 20px;font-weight:800;font-size:16px;cursor:pointer}
button.ghost{background:transparent;border:1px solid var(--line);color:var(--txt);border-radius:8px;padding:6px 10px;cursor:pointer;font-size:13px}
.muted{color:var(--mut);font-size:14px}
pre.out{background:#070b18;border:1px solid var(--line);border-radius:12px;padding:14px;overflow:auto;max-height:460px;font-size:13px;white-space:pre-wrap;word-break:break-all}
.kv{display:grid;grid-template-columns:180px 1fr;gap:8px 14px;font-size:15px}.kv div:nth-child(odd){color:var(--mut)}
.kv div:nth-child(even){word-break:break-all}
.pill{display:inline-block;padding:4px 12px;border-radius:999px;font-weight:800;font-size:14px}
.ok{background:#0d3b2a;color:var(--acc)}.no{background:#3b0d0d;color:var(--bad)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
.price{border:1px solid var(--line);border-radius:14px;padding:18px;background:#0e1530}
.price h3{margin:0 0 6px}.price .amt{font-size:30px;font-weight:800}
.btnlink{display:inline-block;margin-top:10px;background:var(--acc2);color:#06122b;text-decoration:none;font-weight:800;padding:10px 16px;border-radius:10px}
.seal{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
footer{color:var(--mut);font-size:13px;padding:30px 0;text-align:center}
@media(max-width:600px){.kv{grid-template-columns:1fr}}
`;

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6ee7b7"/><stop offset="1" stop-color="#60a5fa"/></linearGradient></defs><circle cx="32" cy="32" r="30" fill="#0b1020" stroke="url(#g)" stroke-width="3"/><path d="M32 12l15 6v12c0 11-6.5 18.5-15 22-8.5-3.5-15-11-15-22V18z" fill="url(#g)"/><path d="M24 32l6 6 11-12" fill="none" stroke="#0b1020" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function head(title, desc) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="alternate icon" href="/favicon.ico"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><style>${STYLE}</style></head>`;
}

function header(env) {
  return `<header><a class="brand" href="/">${LOGO_SVG}<span>ProofStamp</span></a><nav><a href="/#diff">Change-diff</a><a href="/#pricing">Pricing</a><a href="/llms.txt">Docs</a><a href="/.well-known/jwks.json">Public key</a><a href="https://github.com/stunlist1/proofstamp">GitHub</a></nav></header>`;
}

export function renderHomeHtml(env, stats) {
  const starter = env.STRIPE_STARTER_URL || "#pricing";
  const pro = env.STRIPE_PRO_URL || "#pricing";
  return `${head("ProofStamp — Cryptographic Web & Content Notary for AI Agents", "Freeze a tamper-proof, Ed25519-signed snapshot of any URL or document, and prove later whether it changed.")}
<body><div class="wrap">
${header(env)}
<section class="hero"><h1>Prove what a page said, and when.</h1><p>ProofStamp freezes a tamper-proof, cryptographically signed snapshot of any URL, API response, contract, or text. Come back later and get a signed diff proving whether it changed. Verifiable by anyone, offline, forever.</p></section>

<div class="card" id="stamp">
  <div class="tabs"><button class="tab on" data-mode="url" onclick="setMode('url')">Stamp a URL</button><button class="tab" data-mode="text" onclick="setMode('text')">Stamp text / document</button></div>
  <div id="urlBox" class="row"><input id="url" placeholder="https://example.com/pricing" autocomplete="off"><button class="primary" onclick="stamp()">Stamp now</button></div>
  <div id="textBox" style="display:none"><textarea id="text" placeholder="Paste a contract, policy, JSON, prompt, or agent decision log..."></textarea><div class="row" style="margin-top:10px"><input id="label" placeholder="Optional label (e.g. Vendor agreement v2)"><button class="primary" onclick="stamp()">Stamp now</button></div></div>
  <p class="muted" style="margin:10px 0 0">Stamp any URL or text now — 3 free proofs/day. Then $0.005 per proof via x402 USDC, or $1 / $5 API key packs.</p>
  <div id="stampOut" style="display:none;margin-top:14px">
    <div class="row" style="align-items:center;margin-bottom:8px"><span class="pill ok" id="stampStatus">Signed</span><a id="proofLink" href="#" target="_blank" rel="noopener"></a><button class="ghost" onclick="copyText(document.getElementById('proofLink').href,this)">Copy permalink</button><button class="ghost" onclick="copyText(document.getElementById('stampJson').textContent,this)">Copy JSON receipt</button></div>
    <pre class="out" id="stampJson"></pre>
  </div>
  <p class="muted" id="stampErr" style="color:var(--bad)"></p>
</div>

<div class="card" id="diff">
  <h2 style="margin-top:0">Did it change? Get a signed diff.</h2>
  <div class="row"><input id="proofId" placeholder="Baseline proof id"><input id="diffUrl" placeholder="Live URL to re-check (optional if comparing two proofs)"><input id="proofIdB" placeholder="...or second proof id"></div>
  <div class="row" style="margin-top:10px"><button class="primary" onclick="diff()">Compare &amp; sign diff</button></div>
  <div id="diffOut" style="display:none;margin-top:14px"><div class="row" style="align-items:center;margin-bottom:8px"><span class="pill" id="diffStatus"></span><a id="diffLink" href="#" target="_blank" rel="noopener"></a><button class="ghost" onclick="copyText(document.getElementById('diffJson').textContent,this)">Copy JSON receipt</button></div><pre class="out" id="diffJson"></pre></div>
  <p class="muted" id="diffErr" style="color:var(--bad)"></p>
</div>

<div class="card" id="keyBox" style="display:none"><h2 style="margin-top:0">Your API key</h2><p class="muted" id="keyMsg"></p><pre class="out" id="keyVal"></pre><button class="ghost" onclick="copyText(document.getElementById('keyVal').textContent,this)">Copy key</button><p class="muted">Send it as <code>X-API-Key: ps_live_...</code> or <code>Authorization: Bearer ps_live_...</code>.</p></div>

<div class="grid">
  <div class="card"><h3>Tamper-proof receipts</h3><p class="muted">Each proof records SHA-256 hashes of the raw bytes and canonical text, HTTP status, final URL, title, and a UTC timestamp, signed with Ed25519.</p></div>
  <div class="card"><h3>Verify offline</h3><p class="muted">The public key is published at <a href="/.well-known/jwks.json">/.well-known/jwks.json</a>. Anyone can check a receipt without trusting us.</p></div>
  <div class="card"><h3>Built for agents</h3><p class="muted">MCP, A2A, OpenAPI, and x402 pay-per-call on Solana USDC. Evidence for agent decisions, audits, disputes, and compliance.</p></div>
</div>

<div class="card" id="pricing"><h2 style="margin-top:0">Pricing</h2><div class="grid">
  <div class="price"><h3>Free</h3><div class="amt">$0</div><p class="muted">3 proofs/day. Verification always free.</p></div>
  <div class="price"><h3>Starter Pack</h3><div class="amt">$1</div><p class="muted">250 proofs/diffs + instant <code>ps_live_</code> API key.</p><a class="btnlink" href="${esc(starter)}">Buy Starter — $1</a></div>
  <div class="price"><h3>Pro Pack</h3><div class="amt">$5</div><p class="muted">2,000 proofs/diffs + instant <code>ps_live_</code> API key.</p><a class="btnlink" href="${esc(pro)}">Buy Pro — $5</a></div>
  <div class="price"><h3>Pay per call</h3><div class="amt">$0.005</div><p class="muted">USDC on Solana via x402: <a href="/.well-known/x402">/api/x402/stamp</a></p></div>
</div></div>

<p class="muted">Proofs issued: ${esc(stats?.stamps ?? 0)} · Diffs: ${esc(stats?.diffs ?? 0)} · Verifications: ${esc(stats?.verifications ?? 0)}</p>
<footer>ProofStamp by <a href="https://stunlist.com">StunList</a> · <a href="/openapi.json">OpenAPI</a> · <a href="/.well-known/agent.json">A2A card</a> · <a href="/.well-known/mcp.json">MCP card</a></footer>
</div>
<script>
let mode='url';
function setMode(m){mode=m;document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('on',t.dataset.mode===m));document.getElementById('urlBox').style.display=m==='url'?'flex':'none';document.getElementById('textBox').style.display=m==='text'?'block':'none';}
async function copyText(t,btn){try{await navigator.clipboard.writeText(t);const o=btn.textContent;btn.textContent='Copied!';setTimeout(()=>btn.textContent=o,1200);}catch(e){}}
async function stamp(){
  const err=document.getElementById('stampErr');err.textContent='';
  const body=mode==='url'?{url:document.getElementById('url').value.trim()}:{text:document.getElementById('text').value,label:document.getElementById('label').value.trim()||undefined};
  if(mode==='url'&&!body.url){err.textContent='Enter a URL.';return;}
  if(mode==='text'&&!body.text){err.textContent='Paste some text.';return;}
  try{
    const r=await fetch('/api/stamp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json();
    if(!r.ok||!j.ok){err.textContent=r.status===402?(j.message||'Free daily limit reached. See pricing below.'):(j.error||'Something went wrong.');if(r.status===402)document.getElementById('pricing').scrollIntoView({behavior:'smooth'});return;}
    document.getElementById('stampOut').style.display='block';
    const a=document.getElementById('proofLink');a.href=j.proof_url;a.textContent=j.proof_url;
    document.getElementById('stampJson').textContent=JSON.stringify(j,null,2);
    document.getElementById('stampStatus').textContent='Signed · Ed25519 · '+(j.billing&&j.billing.free_remaining_today!==undefined?j.billing.free_remaining_today+' free left today':'paid');
    if(j.id)document.getElementById('proofId').value=j.id;
  }catch(e){err.textContent='Network error: '+e.message;}
}
async function diff(){
  const err=document.getElementById('diffErr');err.textContent='';
  const pid=document.getElementById('proofId').value.trim(),u=document.getElementById('diffUrl').value.trim(),pb=document.getElementById('proofIdB').value.trim();
  const body=pb?{proof_id_a:pid,proof_id_b:pb}:{proof_id:pid,url:u};
  try{
    const r=await fetch('/api/diff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json();
    if(!r.ok||!j.ok){err.textContent=r.status===402?(j.message||'Free daily limit reached.'):(j.error||'Something went wrong.');return;}
    document.getElementById('diffOut').style.display='block';
    const st=document.getElementById('diffStatus');st.textContent=j.changed?'CHANGED':'UNCHANGED';st.className='pill '+(j.changed?'no':'ok');
    const a=document.getElementById('diffLink');a.href=j.diff_url;a.textContent=j.diff_url;
    document.getElementById('diffJson').textContent=JSON.stringify(j,null,2);
  }catch(e){err.textContent='Network error: '+e.message;}
}
document.getElementById('url').addEventListener('keydown',e=>{if(e.key==='Enter')stamp();});
(async function(){
  const q=new URLSearchParams(location.search);const sid=q.get('session_id');
  if(q.get('unlocked')==='1'&&sid){
    const box=document.getElementById('keyBox');box.style.display='block';
    document.getElementById('keyMsg').textContent='Verifying your payment...';
    try{const r=await fetch('/api/verify-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:sid})});const j=await r.json();
      if(j.ok){document.getElementById('keyMsg').textContent=(j.pack||'')+' pack · '+j.credits_remaining+' credits remaining'+(j.already_minted?' (already issued for this purchase)':'');document.getElementById('keyVal').textContent=j.api_key;}
      else{document.getElementById('keyMsg').textContent=j.error||'Could not verify payment.';}
    }catch(e){document.getElementById('keyMsg').textContent='Network error.';}
    box.scrollIntoView({behavior:'smooth'});
  }
  const pre=q.get('url');if(pre){document.getElementById('url').value=pre;}
})();
</script></body></html>`;
}

function fmtTime(iso) {
  try { return new Date(iso).toUTCString(); } catch { return iso; }
}

export function renderProofHtml(env, record, verification) {
  const r = record.receipt;
  const s = env.SITE_URL || "https://proofstamp.stunlist.com";
  const valid = verification?.signature_valid;
  const isDiff = record.kind === "diff";
  const title = isDiff ? "ProofStamp Diff Certificate " + r.id : "ProofStamp Certificate " + r.id;
  const rows = [];
  const add = (k, v) => { if (v !== null && v !== undefined && v !== "") rows.push("<div>" + esc(k) + "</div><div>" + v + "</div>"); };
  add("Proof ID", "<code>" + esc(r.id) + "</code>");
  add("Issued at (UTC)", esc(fmtTime(r.issued_at)));
  if (!isDiff) {
    add("Subject", esc(r.subject_type));
    if (r.url) add("URL", '<a href="' + esc(r.url) + '" rel="nofollow noopener" target="_blank">' + esc(r.url) + "</a>");
    if (r.final_url && r.final_url !== r.url) add("Final URL", esc(r.final_url));
    if (r.http_status !== null) add("HTTP status", esc(r.http_status));
    if (r.title) add(r.subject_type === "text" ? "Label" : "Title", esc(r.title));
    add("Content SHA-256", "<code>" + esc(r.content_sha256) + "</code>");
    add("Raw SHA-256", "<code>" + esc(r.raw_sha256) + "</code>");
    add("Byte length", esc(r.byte_length));
    add("Excerpt", esc(r.excerpt));
  } else {
    add("Result", r.changed ? '<span class="pill no">CHANGED</span>' : '<span class="pill ok">UNCHANGED</span>');
    add("Proof A", '<a href="/proof/' + esc(r.proof_id_a) + '"><code>' + esc(r.proof_id_a) + "</code></a> · " + esc(fmtTime(r.issued_at_a)));
    add("Proof B", '<a href="/proof/' + esc(r.proof_id_b) + '"><code>' + esc(r.proof_id_b) + "</code></a> · " + esc(fmtTime(r.issued_at_b)));
    add("Content SHA-256 A", "<code>" + esc(r.content_sha256_a) + "</code>");
    add("Content SHA-256 B", "<code>" + esc(r.content_sha256_b) + "</code>");
    add("Lines added / removed", esc(r.lines_added) + " / " + esc(r.lines_removed));
  }
  add("Signer key ID", "<code>" + esc(r.signer_kid) + "</code>");
  add("Ed25519 signature", "<code>" + esc(record.signature_b64url) + "</code>");

  let hunks = "";
  if (isDiff && Array.isArray(r.hunks) && r.hunks.length) {
    hunks = '<div class="card"><h3 style="margin-top:0">Sample changes</h3>' + r.hunks.map((h) =>
      '<pre class="out">' + (h.removed || []).map((l) => "- " + esc(l)).join("\n") + ((h.removed || []).length && (h.added || []).length ? "\n" : "") + (h.added || []).map((l) => "+ " + esc(l)).join("\n") + "</pre>").join("") + "</div>";
  }

  const json = JSON.stringify({ receipt: r, signature_b64url: record.signature_b64url, signed_payload: record.signed_payload, signature_algorithm: "Ed25519", jwks_url: s + "/.well-known/jwks.json" }, null, 2);
  const badge = isDiff ? "" : '<div style="margin-top:10px"><img src="/api/badge.svg?id=' + esc(r.id) + '" alt="ProofStamp badge" height="28"> <span class="muted">Embed: <code>&lt;a href="' + esc(s + "/proof/" + r.id) + '"&gt;&lt;img src="' + esc(s + "/api/badge.svg?id=" + r.id) + '"&gt;&lt;/a&gt;</code></span></div>';

  return `${head(title, "Cryptographically signed ProofStamp certificate " + r.id)}
<body><div class="wrap">
${header(env)}
<div class="card">
  <div class="seal">${LOGO_SVG.replace('width="34"','')}<div><h1 style="margin:0">${isDiff ? "Signed Change-Diff Certificate" : "Certificate of Notarization"}</h1>
  <div style="margin-top:6px"><span class="pill ${valid ? "ok" : "no"}">${valid ? "✓ Ed25519 signature verified" : "✗ Signature could not be verified"}</span> <span class="muted">checked ${esc(new Date().toUTCString())}</span></div></div></div>
  <div class="kv" style="margin-top:18px">${rows.join("")}</div>
  ${badge}
  <div class="row" style="margin-top:16px"><a class="btnlink" style="margin-top:0" href="/proof/${esc(r.id)}?format=json" download="proofstamp-${esc(r.id)}.json">Download JSON</a><button class="ghost" onclick="navigator.clipboard.writeText(location.origin+'/proof/${esc(r.id)}')">Copy permalink</button><a class="btnlink" style="margin-top:0;background:#6ee7b7" href="/api/verify?id=${esc(r.id)}">Verify via API</a></div>
</div>
${hunks}
<div class="card"><h3 style="margin-top:0">Signed receipt</h3><pre class="out" id="rj">${esc(json)}</pre><button class="ghost" onclick="navigator.clipboard.writeText(document.getElementById('rj').textContent)">Copy JSON receipt</button>
<p class="muted">Offline verification: <code>signature_b64url</code> is an Ed25519 signature over <code>signed_payload</code> (canonical JSON of the receipt: keys sorted recursively, no whitespace). Public key: <a href="/.well-known/jwks.json">/.well-known/jwks.json</a>.</p></div>
<div class="card" style="text-align:center"><h3 style="margin-top:0">Need to prove what another page says?</h3><p class="muted">Stamp any URL or text — 3 free proofs/day.</p>
<form class="row" action="/" method="get" style="justify-content:center"><input name="url" placeholder="https://..." style="max-width:460px"><button class="primary" type="submit">Stamp it</button></form></div>
<footer>ProofStamp by <a href="https://stunlist.com">StunList</a></footer>
</div></body></html>`;
}

export function renderNotFoundHtml(env, id) {
  return `${head("Proof not found — ProofStamp", "Proof not found")}<body><div class="wrap">${header(env)}<div class="card"><h1>Proof not found</h1><p class="muted">No ProofStamp exists with id <code>${esc(id)}</code>.</p><a class="btnlink" href="/">Stamp a URL</a></div></div></body></html>`;
}

export function renderBadgeSvg(record, valid) {
  const label = "proofstamp";
  let value = "not found";
  let color = "#9f9f9f";
  if (record) {
    if (record.kind === "diff") {
      value = record.receipt.changed ? "changed" : "unchanged";
      color = record.receipt.changed ? "#dfb317" : "#2ea44f";
    } else {
      const d = String(record.receipt.issued_at || "").slice(0, 10);
      value = (valid ? "signed " : "invalid ") + d;
      color = valid ? "#2ea44f" : "#e05d44";
    }
  }
  const lw = 74, vw = Math.round(value.length * 6.6) + 14;
  const w = lw + vw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${label}: ${esc(value)}"><linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><clipPath id="r"><rect width="${w}" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#0b1020"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/><rect width="${w}" height="20" fill="url(#s)"/></g><g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="${lw / 2}" y="14">${label}</text><text x="${lw + vw / 2}" y="14">${esc(value)}</text></g></svg>`;
}
