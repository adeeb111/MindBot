import type { MindBotV2, Lesson } from "./v2.ts";
import { fields, identifier } from "./mir.ts";

export type TeacherEndpoint = {
  providerId: string; endpoint: string; location: "local" | "remote";
  relations: string[]; maxRequests: number; maxCost: number; costPerRequest: number;
};

export function connectTeacher(engine: MindBotV2, host: string, approvedOrigins: readonly string[], options: TeacherEndpoint) {
  if (!identifier(host) || !Array.isArray(approvedOrigins) || approvedOrigins.length > 16) throw Error("Invalid host policy");
  const endpoint = new URL(options.endpoint);
  const loopback = ["127.0.0.1","[::1]"].includes(endpoint.hostname);
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      !approvedOrigins.includes(endpoint.origin) || (options.location === "local" && !loopback) ||
      (endpoint.protocol !== "https:" && !(loopback && endpoint.protocol === "http:"))) throw Error("Teacher endpoint outside policy");
  return engine.selectMentor({ ...options, localOnly: host.toLowerCase() === "topogram" }, async (atom,signal) => {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", credentials: "omit", cache: "no-store", signal,
      headers: {"Content-Type":"application/json","Accept":"application/json"},
      body: JSON.stringify({version:1, question:atom})
    });
    if (!response.ok || !response.body || !response.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
      await response.body?.cancel();
      throw Error("Teacher returned an invalid response");
    }
    const reader = response.body.getReader();
    const bytes: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > 65536) { await reader.cancel(); throw Error("Teacher response byte budget"); }
        bytes.push(chunk.value);
      }
    } finally { reader.releaseLock(); }
    const data: unknown = JSON.parse(Buffer.concat(bytes).toString("utf8"));
    if (!fields(data,"lessons") || !Array.isArray(data.lessons)) throw Error("Invalid teacher envelope");
    return data.lessons as Lesson[];
  });
}
