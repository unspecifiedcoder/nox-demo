import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { NoxClient } from "@hisoka-io/nox-client";
import { handleRpc } from "./rpc-handler.js";

let client: NoxClient | null = null;
let connecting: Promise<NoxClient> | null = null;

async function getClient(): Promise<NoxClient> {
  if (client) return client;
  if (connecting) return connecting;

  console.log("[nox] Initializing NoxClient...");
  connecting = NoxClient.init({ timeoutMs: 30_000 });
  try {
    client = await connecting;
    console.log("[nox] Connected to mixnet");

    // Introspect topology via private fields so we can see what the SDK picked.
    try {
      const c = client as unknown as { nodes?: unknown[]; entryUrl?: string };
      const nodes = c.nodes || [];
      const entryUrl = c.entryUrl;
      const byRole = { entry: 0, mix: 0, exit: 0, relay: 0, unknown: 0 };
      for (const n of nodes as Array<Record<string, unknown>>) {
        const role = String(n.role ?? n.kind ?? "unknown").toLowerCase();
        if (role.includes("entry")) byRole.entry++;
        else if (role.includes("mix")) byRole.mix++;
        else if (role.includes("exit")) byRole.exit++;
        else if (role.includes("relay")) byRole.relay++;
        else byRole.unknown++;
      }
      console.log(`[nox] Topology loaded: ${nodes.length} nodes total`);
      console.log(`[nox]   roles: ${JSON.stringify(byRole)}`);
      console.log(`[nox]   selected entry: ${entryUrl}`);
      const sample = (nodes as Array<Record<string, unknown>>).slice(0, 5).map((n) => {
        const url = (n.url ?? n.httpUrl ?? n.endpoint ?? n.address ?? "?") as string;
        const role = (n.role ?? n.kind ?? "?") as string | number;
        return `${role}:${url}`;
      });
      console.log(`[nox]   sample: ${sample.join(", ")}`);
    } catch (introspectErr) {
      console.warn(
        "[nox] Topology introspection failed:",
        introspectErr instanceof Error ? introspectErr.message : introspectErr,
      );
    }

    return client;
  } catch (err) {
    console.error("[nox] Init failed:", err);
    throw err;
  } finally {
    connecting = null;
  }
}

function resetClient(): void {
  if (client) {
    try {
      client.disconnect();
    } catch {
      // ignore
    }
    client = null;
  }
}

const app = new Hono();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["POST", "GET", "OPTIONS"],
    allowHeaders: ["Content-Type", "Accept"],
  }),
);

app.get("/", (c) => {
  return c.json({ status: "ok", connected: client !== null });
});

app.post("/", async (c) => {
  let nox: NoxClient;
  try {
    nox = await getClient();
  } catch (err) {
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32603,
          message: `Mixnet unavailable: ${err instanceof Error ? err.message : String(err)}`,
        },
      },
      503,
    );
  }

  try {
    const body = await c.req.json();
    const result = await handleRpc(nox, body);
    return c.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("transport") || msg.includes("timeout") || msg.includes("No nodes")) {
      console.error("[nox] Transport failure, resetting client:", msg);
      resetClient();
    }
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32603, message: msg },
      },
      500,
    );
  }
});

const port = Number(process.env.PORT || 3001);

serve({ fetch: app.fetch, port }, () => {
  console.log(`[rpc] NOX RPC server listening on :${port}`);
  getClient().catch(() => {
    /* startup errors already logged */
  });
});

process.on("SIGTERM", () => {
  console.log("[rpc] Shutting down...");
  resetClient();
  process.exit(0);
});
