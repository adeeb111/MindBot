import { fields, validateAtom, type Atom } from "./mir.ts";
import type { MindBotV2 } from "./v2.ts";

const protocol = "2025-06-18";
const tools = [{
  name: "mindbot_query",
  description: "Read reported evidence from the configured MindBot instance.",
  inputSchema: {
    type: "object", required: ["relation", "args"], additionalProperties: false,
    properties: {
      relation: { type: "string", minLength: 1, maxLength: 128 },
      args: { type: "array", minItems: 1, maxItems: 4, items: { type: "string", minLength: 1, maxLength: 128 } }
    }
  },
  annotations: { readOnlyHint: true, openWorldHint: false }
}];

type RequestId = string | number | null;

export function createResearchBridge(engine: MindBotV2, enabled = false) {
  let negotiated = false;
  let initialized = false;

  return function handle(message: unknown) {
    const error = (id: RequestId, code: number, text: string) => ({
      jsonrpc: "2.0", id, error: { code, message: text }
    });
    if (!message || typeof message !== "object" || Array.isArray(message) || !("method" in message) ||
        !("jsonrpc" in message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return error(null, -32600, "Invalid Request");
    }
    const id = "id" in message ? message.id : undefined;
    if (id !== undefined && typeof id !== "string" && !Number.isSafeInteger(id)) {
      return error(null, -32600, "Invalid Request");
    }
    if (id === undefined) {
      if (enabled && negotiated && message.method === "notifications/initialized") initialized = true;
      return undefined;
    }
    const requestId = id as string | number;
    const response = (result: unknown) => ({ jsonrpc: "2.0", id: requestId, result });
    if (!enabled) return error(requestId, -32000, "Research bridge disabled");
    const params = "params" in message ? message.params : undefined;
    switch (message.method) {
      case "initialize":
        if (negotiated) return error(requestId, -32600, "Already initialized");
        negotiated = true;
        return response({ protocolVersion: protocol, capabilities: { tools: {} },
          serverInfo: { name: "mindbot-research", version: "1.1.0" } });
      case "ping":
        return response({});
      case "tools/list":
        if (initialized) return response({ tools });
        break;
      case "tools/call":
        if (!initialized) break;
        if (!fields(params, "name", "arguments") || params.name !== "mindbot_query") {
          return error(requestId, -32602, "Unknown tool or invalid parameters");
        }
        try {
          const atom: unknown = params.arguments;
          validateAtom(atom);
          const output = engine.inspectReport(atom as Atom);
          return response({ content: [{ type: "text", text: JSON.stringify(output) }] });
        } catch {
          return error(requestId, -32602, "Invalid query");
        }
      default:
        return error(requestId, -32601, "Method not found");
    }
    return error(requestId, -32002, "Server not initialized");
  };
}
