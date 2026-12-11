import { fields, identifier } from "./mir.ts";
import type { Document } from "./study.ts";

type ResourcePolicy = {source: string; uri: string; maxBytes: number};
type Call = (method: "resources/read", args: {uri: string}, signal: AbortSignal) => Promise<unknown>;

export function openResourceReader(resources: readonly ResourcePolicy[], call: Call) {
  if (!Array.isArray(resources) || resources.length > 64 || typeof call !== "function") throw Error("Invalid resource policy");
  const allowed = new Map<string, ResourcePolicy>();
  for (const row of resources) {
    if (!identifier(row.source) || typeof row.uri !== "string" || !row.uri.length || row.uri.length > 2048 ||
        !Number.isInteger(row.maxBytes) || row.maxBytes < 1 || row.maxBytes > 65536 || allowed.has(row.source)) {
      throw Error("Invalid allowed resource");
    }
    allowed.set(row.source,{...row});
  }
  const controller = new AbortController();
  return {
    disable() { controller.abort(); },
    async read(source: string, revision: string, signal?: AbortSignal): Promise<Document> {
      const resource = allowed.get(source);
      if (!resource || !identifier(revision)) throw Error("Resource outside policy");
      const deadline = AbortSignal.timeout(5000);
      const fence = AbortSignal.any([controller.signal,deadline,...(signal ? [signal] : [])]);
      fence.throwIfAborted();
      const canceled = new Promise<never>((_,reject) => fence.addEventListener("abort", () =>
        reject(Error("Resource read canceled")), {once:true}));
      const result = await Promise.race([call("resources/read",{uri:resource.uri},fence),canceled]);
      fence.throwIfAborted();
      if (!fields(result,"contents") || !Array.isArray(result.contents) || result.contents.length !== 1) throw Error("Invalid MCP resource");
      const item = result.contents[0];
      if (!fields(item,"uri","mimeType","text") || item.uri !== resource.uri || item.mimeType !== "text/plain" ||
          typeof item.text !== "string" || item.text.length > resource.maxBytes ||
          new TextEncoder().encode(item.text).length > resource.maxBytes) throw Error("Invalid text resource");
      return {source,revision,text:item.text};
    }
  };
}
