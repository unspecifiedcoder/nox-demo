import { useState, useCallback, useMemo } from "react";
import { useAccount, useSendTransaction, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { parseUnits, isAddress, encodeFunctionData } from "viem";
import { ResultCard } from "@/components/shared/ResultCard";
import { ErrorDisplay } from "@/components/shared/ErrorDisplay";
import { RoutingAnimation } from "@/components/shared/RoutingAnimation";
import { WalletConnect } from "@/components/shared/WalletConnect";
import { TokenSelector } from "@/components/shared/TokenSelector";
import { getClient } from "@/lib/nox";
import { usePacketTracker } from "@/hooks/usePacketTracker";
import { pickRepresentativeRoute, type TopologyRoute } from "@/types";
import { ETH_TOKEN, type TokenInfo } from "@/lib/tokens";
import { Radio, ExternalLink } from "lucide-react";

const ERC20_TRANSFER_ABI = [
  {
    name: "transfer",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

interface TxBroadcasterProps {
  topologyRoute: TopologyRoute;
}

type Mode = "raw" | "transfer";

export function TxBroadcaster({ topologyRoute }: TxBroadcasterProps) {
  const [mode, setMode] = useState<Mode>("raw");

  // Raw Hex mode state
  const [rawTx, setRawTx] = useState("");
  const [rpcUrl, setRpcUrl] = useState("");
  const [txHash, setTxHash] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latency, setLatency] = useState<number | null>(null);

  // Transfer mode state
  const { address, isConnected } = useAccount();
  const [token, setToken] = useState<TokenInfo>(ETH_TOKEN);
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [transferError, setTransferError] = useState<string | null>(null);

  const { sendTransactionAsync, isPending: isEthPending } = useSendTransaction();
  const { writeContractAsync, isPending: isErcPending } = useWriteContract();
  const [transferHash, setTransferHash] = useState<`0x${string}` | null>(null);
  const { isLoading: isConfirming, isSuccess: isConfirmed } = useWaitForTransactionReceipt({
    hash: transferHash ?? undefined,
  });

  const { trackOutbound, trackResponse, trackError } = usePacketTracker();

  const activeHash = mode === "raw" ? txHash : transferHash;

  const route = useMemo(
    () => (activeHash ? pickRepresentativeRoute(topologyRoute) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeHash, topologyRoute.entryNodes.length, topologyRoute.mixNodes.length, topologyRoute.exitNodes.length],
  );

  const broadcast = useCallback(async () => {
    const trimmed = rawTx.trim();
    if (!trimmed.startsWith("0x")) {
      setError("Signed transaction must start with 0x");
      return;
    }

    setLoading(true);
    setError(null);
    setTxHash(null);

    const start = Date.now();
    trackOutbound("eth_sendRawTransaction");

    try {
      const client = await getClient();
      const txBytes = new Uint8Array(
        (trimmed.slice(2).match(/.{2}/g) || []).map((b) => parseInt(b, 16)),
      );

      const result = await client.broadcastSignedTransaction(
        txBytes,
        rpcUrl.trim() || undefined,
      );

      const elapsed = Date.now() - start;
      trackResponse("eth_sendRawTransaction", elapsed);
      setLatency(elapsed);

      const hashHex = "0x" + Array.from(result).map((b) => b.toString(16).padStart(2, "0")).join("");
      setTxHash(hashHex);
    } catch (err) {
      trackError("eth_sendRawTransaction");
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [rawTx, rpcUrl, trackOutbound, trackResponse, trackError]);

  const sendTransfer = useCallback(async () => {
    setTransferError(null);
    setTransferHash(null);

    if (!isAddress(recipient)) {
      setTransferError("Invalid recipient address");
      return;
    }

    const trimmedAmount = amount.trim();
    if (!trimmedAmount || Number(trimmedAmount) <= 0) {
      setTransferError("Amount must be greater than 0");
      return;
    }

    try {
      const value = parseUnits(trimmedAmount, token.decimals);
      let hash: `0x${string}`;

      if (token.address === "native") {
        hash = await sendTransactionAsync({
          to: recipient as `0x${string}`,
          value,
        });
      } else {
        hash = await writeContractAsync({
          address: token.address as `0x${string}`,
          abi: ERC20_TRANSFER_ABI,
          functionName: "transfer",
          args: [recipient as `0x${string}`, value],
        });
      }

      setTransferHash(hash);
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : String(err));
    }
  }, [recipient, amount, token, sendTransactionAsync, writeContractAsync]);

  // Debug: log encoded calldata for ERC-20 transfers (helps verify mixnet routing)
  useMemo(() => {
    if (mode === "transfer" && token.address !== "native" && isAddress(recipient) && amount) {
      try {
        const value = parseUnits(amount.trim(), token.decimals);
        encodeFunctionData({
          abi: ERC20_TRANSFER_ABI,
          functionName: "transfer",
          args: [recipient as `0x${string}`, value],
        });
      } catch {
        // ignore parse errors during typing
      }
    }
  }, [mode, token, recipient, amount]);

  const transferBusy = isEthPending || isErcPending || isConfirming;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-serif text-3xl mb-2">TX Broadcaster</h2>
        <p className="text-sm text-fg-muted">
          Broadcast a transaction. The RPC provider never sees your IP.
        </p>
      </div>

      {/* Mode toggle */}
      <div className="flex gap-2 border-b border-fg-faint">
        <button
          onClick={() => setMode("raw")}
          className={`px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b-2 -mb-px transition-colors ${
            mode === "raw" ? "border-fg text-fg" : "border-transparent text-fg-muted hover:text-fg"
          }`}
        >
          Raw Hex
        </button>
        <button
          onClick={() => setMode("transfer")}
          className={`px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b-2 -mb-px transition-colors ${
            mode === "transfer" ? "border-fg text-fg" : "border-transparent text-fg-muted hover:text-fg"
          }`}
        >
          Transfer
        </button>
      </div>

      {mode === "raw" && (
        <>
          <div>
            <label className="text-xs text-fg-muted uppercase tracking-wider block mb-2">
              Signed Transaction (hex)
            </label>
            <textarea
              value={rawTx}
              onChange={(e) => setRawTx(e.target.value)}
              placeholder="0x02f8..."
              rows={6}
              spellCheck={false}
              className="w-full bg-bg-input border border-fg-faint text-fg text-sm px-4 py-3 outline-none resize-none focus:border-accent placeholder:text-fg-muted"
            />
          </div>

          <div>
            <label className="text-xs text-fg-muted uppercase tracking-wider block mb-2">
              Custom RPC URL (optional)
            </label>
            <input
              type="text"
              value={rpcUrl}
              onChange={(e) => setRpcUrl(e.target.value)}
              placeholder="Leave empty to use exit node default"
              className="w-full bg-bg-input border border-fg-faint text-fg text-sm px-4 py-3 outline-none font-mono focus:border-accent placeholder:text-fg-muted"
            />
          </div>

          <button
            onClick={broadcast}
            disabled={loading || !rawTx.trim()}
            className="flex items-center justify-center gap-2 px-5 py-3 border border-fg text-fg text-sm font-semibold uppercase tracking-[0.04em] hover:bg-fg hover:text-bg transition-colors disabled:opacity-30"
          >
            {loading ? (
              <span className="inline-block w-4 h-4 border-2 border-fg-muted border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <Radio size={14} />
                Broadcast
              </>
            )}
          </button>

          {loading && <RoutingAnimation />}
          {error && <ErrorDisplay message={error} />}
        </>
      )}

      {mode === "transfer" && (
        <>
          {!isConnected ? (
            <div className="flex flex-col items-center justify-center py-12 text-center gap-4 border border-fg-faint">
              <p className="text-fg-muted text-sm">Connect a wallet to send a transfer through the mixnet</p>
              <WalletConnect />
            </div>
          ) : (
            <>
              <div className="text-xs text-fg-muted">
                From: <span className="font-mono text-fg-secondary">{address}</span>
              </div>

              <div className="grid grid-cols-[auto_1fr] gap-3">
                <div>
                  <label className="text-xs text-fg-muted uppercase tracking-wider block mb-2">Token</label>
                  <TokenSelector value={token} onChange={setToken} />
                </div>
                <div>
                  <label className="text-xs text-fg-muted uppercase tracking-wider block mb-2">Amount</label>
                  <input
                    type="text"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.01"
                    className="w-full bg-bg-input border border-fg-faint text-fg text-sm px-4 py-3 outline-none font-mono focus:border-accent placeholder:text-fg-muted"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-fg-muted uppercase tracking-wider block mb-2">Recipient</label>
                <input
                  type="text"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="0x..."
                  className="w-full bg-bg-input border border-fg-faint text-fg text-sm px-4 py-3 outline-none font-mono focus:border-accent placeholder:text-fg-muted"
                />
              </div>

              <button
                onClick={sendTransfer}
                disabled={transferBusy || !recipient || !amount}
                className="flex items-center justify-center gap-2 px-5 py-3 border border-fg text-fg text-sm font-semibold uppercase tracking-[0.04em] hover:bg-fg hover:text-bg transition-colors disabled:opacity-30"
              >
                {transferBusy ? (
                  <span className="inline-block w-4 h-4 border-2 border-fg-muted border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Radio size={14} />
                    Send via Mixnet
                  </>
                )}
              </button>

              {transferBusy && <RoutingAnimation />}
              {transferError && <ErrorDisplay message={transferError} />}
            </>
          )}
        </>
      )}

      {activeHash && (
        <ResultCard
          title={mode === "transfer" && isConfirmed ? "Confirmed" : "Broadcasted"}
          latency={latency}
          route={route}
        >
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm text-fg-secondary break-all">{activeHash}</span>
            <a
              href={`https://sepolia.arbiscan.io/tx/${activeHash}`}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 text-accent hover:text-accent-light transition-colors"
            >
              <ExternalLink size={16} />
            </a>
          </div>
        </ResultCard>
      )}

      {mode === "raw" && !txHash && !loading && !error && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <Radio size={36} className="text-fg-faint mb-4" />
          <p className="text-fg-muted text-base">
            Sign a transaction locally, broadcast through the mixnet
          </p>
          <p className="text-fg-muted text-sm mt-2">
            Supports EIP-1559 and legacy transaction formats
          </p>
        </div>
      )}
    </div>
  );
}
