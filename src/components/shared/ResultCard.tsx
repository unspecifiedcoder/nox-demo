import { useState } from "react";
import { formatLatency } from "@/lib/format";
import { SphinxPath } from "@/components/shared/SphinxPath";
import type { RepresentativeRoute } from "@/types";
import { Shield, Link2, Check } from "lucide-react";

interface ResultCardProps {
  title: string;
  latency?: number | null;
  route?: RepresentativeRoute | null;
  shareUrl?: string;
  children: React.ReactNode;
}

export function ResultCard({ title, latency, route, shareUrl, children }: ResultCardProps) {
  const [copied, setCopied] = useState(false);

  const copyLink = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="border border-fg-faint bg-bg-card">
      <div className="flex items-center justify-between px-5 py-3 border-b border-fg-faint gap-3">
        <span className="text-sm font-semibold uppercase tracking-[0.06em] text-fg-secondary truncate">
          {title}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {latency != null && (
            <span className="flex items-center gap-1.5 text-xs text-[var(--color-olive)] font-mono bg-[var(--color-olive)]/8 px-2.5 py-1">
              <Shield size={12} />
              Routed privately in {formatLatency(latency)}
            </span>
          )}
          {shareUrl && (
            <button
              onClick={copyLink}
              className="p-1.5 text-fg-muted hover:text-fg transition-colors border border-fg-faint"
              title="Copy shareable link"
            >
              {copied ? <Check size={12} /> : <Link2 size={12} />}
            </button>
          )}
        </div>
      </div>
      {route && <SphinxPath route={route} />}
      <div className="p-5">{children}</div>
    </div>
  );
}
