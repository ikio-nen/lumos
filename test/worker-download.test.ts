import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { signDownloadPayload } from "../worker/crypto.ts";

// The Worker uses extensionless imports (resolved by wrangler); teach Node the same.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { default: worker } = await import("../worker/index.ts");

const SECRET = "test-signing-secret";
const { DEFAULT_APP_CONFIG } = await import("../worker/types.ts");
const KEY = DEFAULT_APP_CONFIG.installerKey;

async function download(asset: Response, r2Body?: string) {
  const writes: string[] = [];
  const row = {
    id: "tok",
    build_config_json: "{}",
    disabled: 0,
    expires_at: null,
    max_downloads: null,
    download_count: 0,
  };
  const env = {
    DOWNLOAD_SIGNING_SECRET: SECRET,
    CONFIG: { get: async () => null },
    ASSETS: { fetch: async () => asset },
    INSTALLERS: r2Body && {
      get: async () => ({
        body: new Response(r2Body).body,
        size: r2Body.length,
        writeHttpMetadata() {},
      }),
    },
    DB: {
      prepare: (sql: string) => ({
        bind: () => ({
          first: async () => row,
          run: async () => void writes.push(sql),
        }),
      }),
    },
  };
  const exp = Math.floor(Date.now() / 1000) + 60;
  const sig = await signDownloadPayload(SECRET, { tokenId: "tok", r2Key: KEY, exp });
  const req = new Request(`https://lumos.test/api/dl?t=tok&exp=${exp}&sig=${sig}`);
  const res = await worker.fetch(req, env as never);
  return { res, counted: writes.some((sql) => sql.startsWith("UPDATE tokens")) };
}

const spaFallback = () =>
  new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } });

test("/api/dl serves the bundled installer", async () => {
  const exe = new Response("MZ", { headers: { "content-type": "application/octet-stream" } });
  const { res, counted } = await download(exe);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "MZ");
  assert.equal(counted, true);
});

test("/api/dl returns installer_missing, uncounted, when assets answer with the SPA page", async () => {
  const { res, counted } = await download(spaFallback());
  assert.equal(res.status, 404);
  assert.equal(((await res.json()) as { code: string }).code, "installer_missing");
  assert.equal(counted, false);
});

test("/api/dl falls through to R2 when assets answer with the SPA page", async () => {
  const { res } = await download(spaFallback(), "MZ-r2");
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "MZ-r2");
});
