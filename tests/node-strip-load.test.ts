import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* Node runs these files with type stripping only, which refuses some TypeScript (parameter properties, enums).
   The test runner compiles TypeScript fully and would not notice, so load each file in plain Node. */
describe("plain Node can load every V2 and SDK module", () => {
  it("loads each file with type stripping", () => {
    const root = new URL("../src/", import.meta.url);
    const files = [...readdirSync(new URL("developmental/", root)).map(f => "developmental/" + f), ...readdirSync(new URL("sdk/", root)).map(f => "sdk/" + f)]
      .filter(f => f.endsWith(".ts") && !f.includes("browser-store") && !f.includes("tesseract"));
    const script = `for (const f of ${JSON.stringify(files)}) { try { await import(new URL(f, ${JSON.stringify(root.href)})); } catch (e) { if (String(e.code).startsWith("ERR_UNSUPPORTED_TYPESCRIPT") || e instanceof SyntaxError) { console.log(f + ": " + e.message.split("\\n")[0]); process.exitCode = 1; } } }`;
    let out = "";
    try { out = execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 60000 }); }
    catch (error) { out = String((error as { stdout?: string }).stdout ?? error); }
    expect(out.trim()).toBe("");
  }, 70000);
});
