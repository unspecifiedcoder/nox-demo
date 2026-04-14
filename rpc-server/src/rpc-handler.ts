import type { NoxClient } from "@hisoka-io/nox-client";
import { isStatic, STATIC_RESPONSES } from "./methods.js";

interface JsonRpcRequest {
  jsonrpc?: string;
  id: string | number | null;
  method: string;
  params?: unknown;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

function makeError(id: string | number | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

async function handleSingle(client: NoxClient, req: JsonRpcRequest): Promise<JsonRpcResponse> {
  if (!req.method || typeof req.method !== "string") {
    return makeError(req.id, -32600, "Invalid request: missing method");
  }

  if (isStatic(req.method)) {
    return { jsonrpc: "2.0", id: req.id, result: STATIC_RESPONSES[req.method] };
  }

  // Broadcasts use the SDK's dedicated path; generic rpcCall blocks eth_sendRawTransaction.
  if (req.method === "eth_sendRawTransaction") {
    try {
      const hex = Array.isArray(req.params) ? (req.params[0] as unknown) : undefined;
      if (typeof hex !== "string" || !hex.startsWith("0x")) {
        return makeError(req.id, -32602, "eth_sendRawTransaction: expected 0x-prefixed hex string");
      }
      const bytes = new Uint8Array(
        (hex.slice(2).match(/.{2}/g) || []).map((b) => parseInt(b, 16)),
      );
      const response = await client.broadcastSignedTransaction(bytes);
      console.log(`[rpc] broadcastSignedTransaction response: ${response.length} bytes`);

      let hashHex: string | undefined;
      const text = new TextDecoder().decode(response);
      console.log(`[rpc] response as text:`, text.slice(0, 300));

      // Exit node returns "tx_error:..." on failure
      if (text.startsWith("tx_error:")) {
        const errMsg = text.slice("tx_error:".length).trim();
        const m = errMsg.match(/code:\s*(-?\d+)/);
        const code = m ? parseInt(m[1], 10) : -32603;
        return makeError(req.id, code, errMsg);
      }

      // Hash may appear as 0x<64 hex> embedded in any response format
      const hashMatch = text.match(/0x[0-9a-fA-F]{64}/);
      if (hashMatch) {
        hashHex = hashMatch[0];
      }

      // JSON-wrapped response
      if (!hashHex) {
        try {
          const parsed = JSON.parse(text);
          if (typeof parsed === "string" && parsed.startsWith("0x")) hashHex = parsed;
          else if (parsed && typeof parsed.result === "string") hashHex = parsed.result;
          else if (parsed && parsed.error) return makeError(req.id, -32603, JSON.stringify(parsed.error));
        } catch {
          // not JSON
        }
      }

      // Raw 32-byte hash
      if (!hashHex && response.length === 32) {
        hashHex = "0x" + Array.from(response).map((b) => b.toString(16).padStart(2, "0")).join("");
      }

      if (!hashHex) {
        return makeError(req.id, -32603, `Broadcast returned unexpected response: ${text.slice(0, 150)}`);
      }

      console.log(`[rpc] broadcast tx hash: ${hashHex}`);
      return { jsonrpc: "2.0", id: req.id, result: hashHex };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[rpc] eth_sendRawTransaction (broadcast) failed:`, msg);
      return makeError(req.id, -32603, `Broadcast failed: ${msg}`);
    }
  }

  const maxRetries = 3;
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const upstream = await client.rpcCall(req.method, (req.params as unknown[]) || []);
      if (upstream && typeof upstream === "object" && ("result" in upstream || "error" in upstream)) {
        const u = upstream as { result?: unknown; error?: { code: number; message: string } };
        return {
          jsonrpc: "2.0",
          id: req.id,
          ...(u.result !== undefined ? { result: u.result } : {}),
          ...(u.error ? { error: u.error } : {}),
        };
      }
      return { jsonrpc: "2.0", id: req.id, result: upstream };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < maxRetries - 1 && msg.includes("transport")) {
        console.warn(`[rpc] ${req.method} attempt ${attempt + 1} failed, retrying...`);
        continue;
      }
      console.error(`[rpc] ${req.method} failed:`, msg);
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  return makeError(req.id, -32603, `Mixnet error: ${msg}`);
}

export async function handleRpc(
  client: NoxClient,
  body: JsonRpcRequest | JsonRpcRequest[],
): Promise<JsonRpcResponse | JsonRpcResponse[]> {
  if (Array.isArray(body)) {
    return Promise.all(body.map((req) => handleSingle(client, req)));
  }
  return handleSingle(client, body);
}
