# NOX RPC Server

A standard JSON-RPC endpoint that routes every Ethereum call through the NOX
mixnet. MetaMask or any wallet/dApp that can be pointed at a custom RPC URL
talks to this server like a normal RPC, but under the hood every call is
forwarded through `@hisoka-io/nox-client` — a Sphinx-encrypted onion-routed
network of relay nodes — before it reaches the actual chain RPC.

End result: the public RPC provider Arbitrum uses sees the broadcast coming
from a mixnet exit node, not from the user's IP.

## Architecture

```
MetaMask / dApp
      │  (standard JSON-RPC over HTTP)
      ▼
┌────────────────────────────────────┐
│  rpc-server (this project, :3001)  │
│                                    │
│  • Hono HTTP server                │
│  • NoxClient from nox-client SDK   │
│  • Dispatches per method:          │
│      - static (answered locally)   │
│      - eth_sendRawTransaction      │
│        → broadcastSignedTransaction│
│      - everything else → rpcCall   │
└────────────────────────────────────┘
      │
      │  Sphinx-encrypted packets
      ▼
┌────────────────────────────────────┐
│  NOX mixnet                        │
│  entry → mix → exit (3 hops)       │
│  AWS-hosted, *.nox.hisoka.io       │
└────────────────────────────────────┘
      │
      │  plaintext RPC call from exit node
      ▼
  Arbitrum Sepolia public RPC
      │
      ▼
    Chain
```

## What's in the box

```
rpc-server/
  src/
    index.ts          Hono server, NoxClient lifecycle, topology logging
    rpc-handler.ts    JSON-RPC dispatcher: static / broadcast / generic
    methods.ts        Static method allowlist (answered locally)
  package.json        Dev / build / start scripts
  tsconfig.json       Strict, NodeNext modules, ES2022 target
  README.md           You are here
```

### Method handling

Three code paths:

1. **Static methods** (`eth_chainId`, `net_version`, `web3_clientVersion`) are
   answered locally without a mixnet roundtrip. Their values never change for
   a given chain, so this saves latency.

2. **`eth_sendRawTransaction`** goes through the SDK's dedicated
   `broadcastSignedTransaction(bytes)`. The generic `rpcCall` path blocks
   `eth_sendRawTransaction` at the NOX exit nodes (anti-abuse policy), so the
   dedicated path is required for any wallet to broadcast through the mixnet.

3. **Everything else** (`eth_getBalance`, `eth_call`, `eth_estimateGas`,
   `eth_blockNumber`, `eth_getTransactionByHash`, etc.) goes through the
   generic `rpcCall(method, params)` — which the exit node forwards to the
   configured Arbitrum RPC after Sphinx unwrapping.

Three attempts with different entry-node selection on transient transport
failures.

### Broadcast response parsing

NOX exit nodes don't return standard JSON-RPC for broadcasts. They return one
of:

- **Success:** 32 raw bytes = the tx hash
- **Failure:** a plain-text string prefixed `tx_error:...` (e.g. nonce too
  high, gas too low, replacement underpriced)
- **Occasionally:** JSON-wrapped response (`{"result":"0x..."}` or similar)

`rpc-handler.ts` handles all three shapes defensively and converts each into
a proper JSON-RPC 2.0 response the wallet can understand. Without this
parsing, broadcast failures would look like fake tx hashes and wallets would
poll for nonexistent transactions forever.

### Topology introspection

On startup, the server logs what the SDK loaded:

```
[nox] Topology loaded: 10 nodes total
[nox]   roles: {"entry":0,"mix":0,"exit":0,"relay":0,"unknown":10}
[nox]   selected entry: https://nox-1.hisoka.io
[nox]   sample: 1:http://34.237.170.1:15002, ...
```

This reaches into the SDK's internal node list and selected entry URL to
prove a) the mixnet topology fetch succeeded, b) which entry node was
picked for this session, c) real AWS EC2 IPs are in the topology. Useful
for debugging and for demoing that calls really route through the mixnet.

*Note:* the `roles` breakdown shows all as "unknown" because node role is
stored as a numeric value in this SDK version, not a string. The sample
line shows the numeric role (`1:`, `2:`) prefix.

## Quick start

```bash
# install deps
pnpm install          # or npm install

# dev (tsx watch, auto-reload on source edit)
npm run dev

# build + run (production path)
npm run build
npm start

# typecheck without emitting
npm run typecheck
```

Server listens on port `3001` by default, or `$PORT` if set.

## Usage — pointing a wallet at it

### From the included dApp

Run the frontend with `VITE_RPC_URL` set:

```bash
cd ..
VITE_RPC_URL=http://localhost:3001 pnpm dev
```

Wagmi will use this URL for non-wallet reads (public client calls).

### From MetaMask

Wallet transactions go through MetaMask's *own* configured RPC, not the
dApp's wagmi transport. To route broadcasts through the mixnet, you have
to change MetaMask's network config:

1. MetaMask → Settings → Networks → Arbitrum Sepolia → Edit
2. Set RPC URL to `http://localhost:3001`
3. Save

Now every transaction MetaMask sends on Arbitrum Sepolia goes through
this server → mixnet → chain. Reads performed by MetaMask (`eth_chainId`,
`eth_getBlockByNumber`, etc.) also route through, which is visible in the
server logs.

## Quick sanity tests

Health check:

```bash
curl http://localhost:3001
# {"status":"ok","connected":true}
```

Static method (no mixnet roundtrip, instant):

```bash
curl -X POST http://localhost:3001 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}'
# {"jsonrpc":"2.0","id":1,"result":"0x66eee"}
```

Mixnet-routed read (takes 1-3s):

```bash
curl -X POST http://localhost:3001 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
# {"jsonrpc":"2.0","id":1,"result":"0x<blockNumber>"}
```

Batch:

```bash
curl -X POST http://localhost:3001 \
  -H "Content-Type: application/json" \
  -d '[{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1},{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":2}]'
```

PowerShell equivalents use `Invoke-RestMethod` (since `curl` is an alias for
`Invoke-WebRequest` which parses flags differently), or use `curl.exe`
explicitly.

## What the privacy model actually guarantees

| Observer                    | Can see your IP? | Can see the RPC request? |
|-----------------------------|:----------------:|:------------------------:|
| Arbitrum public RPC provider|        ❌        |            ✅            |
| NOX mixnet entry node       |        ✅        |            ❌            |
| NOX mixnet mix node         |        ❌        |            ❌            |
| NOX mixnet exit node        |        ❌        |            ✅            |
| Chain / block explorer      |        ❌        |     ✅ (public data)     |

- Your IP is known only to the entry node.
- The plaintext request is known only to the exit node.
- No single relay sees both.
- On-chain privacy (wallet address ↔ activity) is **not** addressed —
  that's a separate concern the mixnet doesn't solve.

## Known behaviors and caveats

- **Node.js runtime:** requires Node 20.19+ or 22.12+ for native `fetch` to
  reliably POST large (~32KB) Sphinx packets. Some older 22.x versions have
  undici quirks around large binary POST bodies. The SDK tarball built
  locally (referenced in `pnpm-lock`) includes a `toFetchBody()` helper that
  converts `Uint8Array` → `Buffer` and sets explicit `Content-Length` to
  mitigate.
- **Entry node selection:** the SDK picks one entry URL per client instance.
  If the picked entry is flaky, restart the server — it'll likely pick a
  different one (observed: `nox-1.hisoka.io` ↔ `nox-2.hisoka.io` rotation).
- **`eth_call` with no `to` field:** MetaMask probes with malformed
  `eth_call` requests for feature detection. These are logged as failures
  by the server but are harmless — MetaMask doesn't care about the response.
- **Gas estimation on Arb Sepolia:** occasionally MetaMask's default
  `maxFeePerGas` is a hair below the current base fee. Wallet users may need
  to bump manually (`Edit → Advanced` in the MetaMask confirm popup).

## Deploying publicly

To use this with a public dApp (so users don't have to run it locally), the
server needs to be deployed to a host that:

- Runs a long-lived Node.js process (not serverless — `NoxClient` holds
  persistent state)
- Allows outbound HTTPS to `*.nox.hisoka.io`
- Serves HTTPS on your domain (MetaMask refuses plain HTTP except on
  localhost)

Suitable hosts: Railway, Fly.io, Render, or a plain VPS. Dockerfile not yet
included — a simple one would just `npm install`, `npm run build`, then
`CMD ["node", "dist/index.js"]`.

Additional considerations for production:

- Rate limiting (Cloudflare in front, or a Hono middleware)
- Method allowlist (restrict to known-good `eth_*`, `net_*`, `web3_*`)
- Structured logging / monitoring
- CORS policy tightened to known dApp origins (default is `*`)
