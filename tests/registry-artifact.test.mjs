import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import {
  registryPackageUrl,
  verifyRegistryArtifact,
} from "../tools/release/verify-registry-artifact.mjs";

const bytes = Buffer.from("synthetic fixture");
const sha = createHash("sha256").update(bytes).digest("hex");
const version = "1.0.0";
const sleep = async () => {};

test("each registry receipt verifies downloaded exact bytes and version", async () => {
  for (const registry of ["marketplace", "open-vsx"]) {
    let requested;
    const receipt = await verifyRegistryArtifact(registry, version, sha, {
      fetcher: async (url, options) => {
        requested = url;
        assert.equal(options.redirect, "manual");
        assert.equal(options.method, "GET");
        return new Response(bytes);
      },
      sleep,
    });
    assert.equal(requested, registryPackageUrl(registry, version));
    assert.equal(receipt.artifactSha256, sha);
    assert.equal(receipt.version, version);
    assert.equal(receipt.result, "PASS");
    assert.equal(receipt.bytes, bytes.length);
  }
});

test("registry byte mismatches do not retry, overwrite or grant a receipt", async () => {
  let calls = 0;
  await assert.rejects(
    verifyRegistryArtifact("marketplace", version, sha, {
      fetcher: async () => {
        calls++;
        return new Response("different artifact");
      },
      sleep,
    }),
    /REGISTRY_ARTIFACT_MISMATCH/,
  );
  assert.equal(calls, 1);
});

test("registry eventual visibility is bounded and redirects cannot escape trusted HTTPS endpoints", async () => {
  let attempts = 0;
  const receipt = await verifyRegistryArtifact("open-vsx", version, sha, {
    fetcher: async () =>
      ++attempts < 3
        ? new Response(null, { status: 404 })
        : new Response(bytes),
    sleep,
  });
  assert.equal(receipt.result, "PASS");
  assert.equal(attempts, 3);
  for (const url of [
    "http://open-vsx.org/file",
    "https://127.0.0.1/file",
    "https://open-vsx.org.evil.example/file",
    "https://user@open-vsx.org/file",
  ]) {
    let calls = 0;
    await assert.rejects(
      verifyRegistryArtifact("open-vsx", version, sha, {
        fetcher: async () => {
          calls++;
          return new Response(null, {
            status: 302,
            headers: { location: url },
          });
        },
        sleep,
      }),
      /REGISTRY_REDIRECT_BLOCKED/,
    );
    assert.equal(calls, 1);
  }
  await assert.rejects(
    verifyRegistryArtifact("open-vsx", version, sha, {
      fetcher: async () => new Response(null, { status: 404 }),
      sleep,
      attempts: 2,
    }),
    /REGISTRY_NOT_VISIBLE/,
  );
  await assert.rejects(
    verifyRegistryArtifact("open-vsx", version, sha, {
      fetcher: async () =>
        new Response(bytes, { headers: { "content-length": "999999999" } }),
      sleep,
    }),
    /REGISTRY_ARTIFACT_LIMIT/,
  );
  assert.throws(() => registryPackageUrl("open-vsx", "../latest"));
});

test("Marketplace gzip transfer is verified over the decompressed exact VSIX bytes", async () => {
  const compressed = gzipSync(bytes);
  const receipt = await verifyRegistryArtifact("marketplace", version, sha, {
    fetcher: async () =>
      new Response(compressed, {
        headers: {
          "content-encoding": "gzip",
          "content-length": String(compressed.length),
        },
      }),
    sleep,
  });
  assert.equal(receipt.artifactSha256, sha);
  assert.equal(receipt.bytes, bytes.length);
  for (const body of [gzipSync(Buffer.from("other artifact")), compressed]) {
    await assert.rejects(
      verifyRegistryArtifact("marketplace", version, sha, {
        fetcher: async () =>
          new Response(body, {
            headers: {
              "content-encoding": "gzip",
              "content-length": String(
                body === compressed ? body.length + 1 : body.length,
              ),
            },
          }),
        sleep,
      }),
      /REGISTRY_ARTIFACT_MISMATCH|REGISTRY_HTTP_REJECTED/,
    );
  }
  await assert.rejects(
    verifyRegistryArtifact("marketplace", version, sha, {
      fetcher: async () =>
        new Response(Buffer.from("not gzip"), {
          headers: { "content-encoding": "gzip" },
        }),
      sleep,
    }),
    /REGISTRY_HTTP_REJECTED/,
  );
});

test("Open VSX download redirect to its Eclipse content host is trusted exactly", async () => {
  const urls = [];
  const receipt = await verifyRegistryArtifact("open-vsx", version, sha, {
    fetcher: async (url) => {
      urls.push(url);
      return urls.length === 1
        ? new Response(null, {
            status: 302,
            headers: {
              location:
                "https://openvsx.eclipsecontent.org/armotusitio/persistivo/1.0.0/armotusitio.persistivo-1.0.0.vsix",
            },
          })
        : new Response(bytes);
    },
    sleep,
  });
  assert.equal(receipt.result, "PASS");
  assert.equal(urls.length, 2);
  await assert.rejects(
    verifyRegistryArtifact("open-vsx", version, sha, {
      fetcher: async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://evil.eclipsecontent.org/file.vsix" },
        }),
      sleep,
    }),
    /REGISTRY_REDIRECT_BLOCKED/,
  );
});

test("registry receipts reject contradictory transport metadata even for matching bytes", async () => {
  for (const headers of [
    { "content-length": String(bytes.length + 1) },
    { "content-length": String(bytes.length - 1) },
    { "content-encoding": "br" },
  ]) {
    let calls = 0;
    await assert.rejects(
      verifyRegistryArtifact("open-vsx", version, sha, {
        fetcher: async () => {
          calls++;
          return new Response(bytes, { headers });
        },
        sleep,
      }),
      /REGISTRY_HTTP_REJECTED/,
    );
    assert.equal(calls, 1);
  }
});
