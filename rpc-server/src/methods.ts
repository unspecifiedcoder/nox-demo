export const STATIC_RESPONSES: Record<string, string> = {
  eth_chainId: "0x66eee",
  net_version: "421614",
  web3_clientVersion: "NoxShield/1.0.0",
};

export function isStatic(method: string): boolean {
  return method in STATIC_RESPONSES;
}
