import { ARB_SEPOLIA_TOKENS, type TokenInfo } from "@/lib/tokens";

interface TokenSelectorProps {
  value: TokenInfo;
  onChange: (token: TokenInfo) => void;
}

export function TokenSelector({ value, onChange }: TokenSelectorProps) {
  return (
    <select
      value={value.symbol}
      onChange={(e) => {
        const next = ARB_SEPOLIA_TOKENS.find((t) => t.symbol === e.target.value);
        if (next) onChange(next);
      }}
      className="bg-bg-input border border-fg-faint text-fg text-sm px-4 py-3 outline-none font-mono focus:border-accent"
    >
      {ARB_SEPOLIA_TOKENS.map((t) => (
        <option key={t.symbol} value={t.symbol}>
          {t.symbol}
        </option>
      ))}
    </select>
  );
}
