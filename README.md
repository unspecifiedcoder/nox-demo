# Nox Demo Example

> ⚠️ **Fork notice — experimental branch (`feat/wallet-features-v2`)**
>
> This fork adds four things on top of the upstream `main`:
>
> 1. **Custom RPC server** in [`rpc-server/`](./rpc-server/) — a Node.js JSON-RPC
>    gateway that routes every Ethereum call through the NOX mixnet. See
>    [`rpc-server/README.md`](./rpc-server/README.md) for the full architecture,
>    testing steps, and privacy model.
> 2. **Transfer mode** in the Broadcast tab — users can send ETH or NOX-STK via
>    MetaMask, with the signed transaction broadcast through the mixnet.
> 3. **Wallet connect** in the header (wagmi + injected MetaMask connector).
> 4. **Shareable deep links** and **Sphinx path** visualization on result cards.
>
> **Do not merge this branch into upstream `main` as-is.** The custom RPC server
> runs only on a developer's local machine right now, and end-to-end mixnet
> routing for MetaMask transactions requires each user to manually point
> MetaMask's Arbitrum Sepolia RPC URL at the server (e.g. `http://localhost:3001`).
>
> **To land this in `main`, the RPC server needs to be deployed to a public
> host** (Railway / Fly.io / Render / VPS) on an HTTPS subdomain (MetaMask
> refuses non-localhost HTTP), with:
>
> - TLS via the host platform (Let's Encrypt)
> - DNS record pointing a subdomain at the host
> - Rate limiting (Cloudflare in front is the easy path)
> - Method allowlist tightening (only `eth_*` / `net_*` / `web3_*`)
> - CORS origin tightened from `*` to known dApp origins
> - An in-app "Add NOX-privacy network" button that triggers MetaMask's
>   `wallet_addEthereumChain` with the deployed RPC URL, so users don't have
>   to edit MetaMask settings by hand
>
> Once deployed, the frontend's `VITE_RPC_URL` env var points at the public
> endpoint and the Transfer flow works for any visitor without local setup.
> Deployment checklist and Dockerfile notes are in
> [`rpc-server/README.md`](./rpc-server/README.md#deploying-publicly).

A private web3 explorer powered by the [Nox mixnet](https://github.com/hisoka-io/nox).
Your queries route through 3 encrypted hops, so no RPC provider sees your IP.

## Features

- Wallet portfolio with ETH and ERC-20 balances
- Transaction lookup and contract reader (ABIs auto-fetched)
- Broadcast pre-signed transactions through the mixnet
- Live visualization of packets routing through the network
- Multichain: Arbitrum Sepolia, Ethereum, Arbitrum, Base, Optimism

The exit node fetches the data; it never sees who asked.

## Development

```bash
pnpm install
pnpm dev
```

## How It Works

```
┌─────────┐   ┌───────┐   ┌─────┐   ┌──────┐   ┌──────────────┐
│ Browser │──▶│ Entry │──▶│ Mix │──▶│ Exit │──▶│ Blockscout / │
└─────────┘   └───────┘   └─────┘   └──────┘   │     RPC      │
     ▲                                         └──────┬───────┘
     └──────────────── SURB return path ──────────────┘
```

`@hisoka-io/nox-client` handles packet construction, 3-hop routing, SURB decryption, and fragment reassembly. Sphinx crypto runs in-browser via WASM.

| Network          | Chain            | Seed                                  |
| ---------------- | ---------------- | ------------------------------------- |
| Live NOX testnet | Arbitrum Sepolia | `https://api.hisoka.io/seed/topology` |

## License

[MIT](./LICENSE)
