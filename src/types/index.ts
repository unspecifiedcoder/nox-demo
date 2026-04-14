import type { TopologyNode } from "@/hooks/useTopology";

export type Tab = "balance" | "tx" | "contract" | "broadcast";

export interface TabConfig {
  id: Tab;
  label: string;
  shortcut: string;
  arbSepoliaOnly?: boolean;
}

export const TABS: TabConfig[] = [
  { id: "balance", label: "Balance", shortcut: "1" },
  { id: "tx", label: "Transaction", shortcut: "2" },
  { id: "contract", label: "Contract", shortcut: "3", arbSepoliaOnly: true },
  { id: "broadcast", label: "Broadcast", shortcut: "4", arbSepoliaOnly: true },
];

export interface TopologyRoute {
  entryNodes: TopologyNode[];
  mixNodes: TopologyNode[];
  exitNodes: TopologyNode[];
}

export interface RepresentativeRoute {
  entry: { id: string };
  mix: { id: string };
  exit: { id: string };
}

export function pickRepresentativeRoute(topology: TopologyRoute): RepresentativeRoute | null {
  if (topology.entryNodes.length === 0 || topology.mixNodes.length === 0 || topology.exitNodes.length === 0) {
    return null;
  }
  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
  return {
    entry: pick(topology.entryNodes),
    mix: pick(topology.mixNodes),
    exit: pick(topology.exitNodes),
  };
}
