import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import "./testing/scrub-ambient-omb-env.ts";

const dirs: string[] = [];
afterEach(() => {
  delete process.env.OMB_DATA_DIR;
  delete process.env.OPENMAUSBOT_TOKEN;
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.unstubAllGlobals();
  vi.resetModules();
});

const json = (body: unknown) => ({
  ok: true, status: 200, statusText: "OK",
  json: vi.fn(async () => body), text: vi.fn(async () => JSON.stringify(body)),
}) as any;

describe("MCP discovery after the local app moves ports", () => {
  it("re-reads the port file after a transport failure instead of keeping the old URL", async () => {
    const directory = mkdtempSync(join(tmpdir(), "omb-mcp-rediscover-"));
    dirs.push(directory);
    writeFileSync(join(directory, "server-port"), "18799\n", { mode: 0o600 });
    process.env.OMB_DATA_DIR = directory;
    process.env.OPENMAUSBOT_TOKEN = "proxy-token";
    globalThis.fetch = vi.fn(async (input: any) => {
      const url = String(input);
      if (url === "http://127.0.0.1:18799/api/health") return json({ app: "openmausbot" });
      if (url === "http://127.0.0.1:18799/api/bots") throw new TypeError("fetch failed");
      if (url === "http://127.0.0.1:18800/api/health") return json({ app: "openmausbot" });
      if (url === "http://127.0.0.1:18800/api/bots") return json({ bots: [] });
      throw new Error(`unexpected ${url}`);
    }) as any;

    const { request } = await import("../scripts/mcp-server.ts");
    await expect(request("/api/bots")).rejects.toThrow("fetch failed");
    writeFileSync(join(directory, "server-port"), "18800\n", { mode: 0o600 });
    await expect(request("/api/bots")).resolves.toEqual({ bots: [] });
  });
});
