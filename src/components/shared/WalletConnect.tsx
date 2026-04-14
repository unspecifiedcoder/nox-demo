import { useAccount, useConnect, useDisconnect } from "wagmi";
import { injected } from "wagmi/connectors";
import { truncateAddress } from "@/lib/format";
import { Wallet, LogOut } from "lucide-react";

export function WalletConnect() {
  const { address, isConnected } = useAccount();
  const { connect } = useConnect();
  const { disconnect } = useDisconnect();

  if (isConnected && address) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="text-[0.6rem] font-mono text-fg-secondary hidden sm:inline">
          {truncateAddress(address, 4)}
        </span>
        <button
          onClick={() => disconnect()}
          className="p-1.5 text-fg-muted hover:text-fg transition-colors"
          title="Disconnect wallet"
        >
          <LogOut size={14} />
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={() => connect({ connector: injected() })}
      className="flex items-center gap-1.5 px-2 py-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-fg-muted hover:text-fg border border-fg-faint hover:border-fg-muted transition-colors"
    >
      <Wallet size={12} />
      <span className="hidden sm:inline">Connect</span>
    </button>
  );
}
