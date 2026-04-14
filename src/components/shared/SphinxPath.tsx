import type { RepresentativeRoute } from "@/types";
import { truncateAddress } from "@/lib/format";

interface SphinxPathProps {
  route: RepresentativeRoute;
}

export function SphinxPath({ route }: SphinxPathProps) {
  const nodes = [
    { id: route.entry.id, label: "entry" },
    { id: route.mix.id, label: "mix" },
    { id: route.exit.id, label: "exit" },
  ];

  return (
    <div className="flex items-center gap-1.5 text-[0.6rem] font-mono text-fg-muted flex-wrap px-5 py-2 border-t border-fg-faint">
      <span className="text-fg-secondary">You</span>
      {nodes.map((node) => (
        <span key={node.label} className="flex items-center gap-1.5">
          <span className="text-fg-faint">&rarr;</span>
          <span className="text-[var(--color-olive)]">
            {truncateAddress(node.id, 3)}
          </span>
          <span className="text-fg-faint">({node.label})</span>
        </span>
      ))}
    </div>
  );
}
