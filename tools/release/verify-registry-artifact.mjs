import { createHash } from "node:crypto";
import { Readable, Transform } from "node:stream";
import { createGunzip } from "node:zlib";
import { request as httpsRequest } from "node:https";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const maxBytes = 32 * 1024 * 1024;
const redirects = new Set([301, 302, 303, 307, 308]);

export function registryPackageUrl(registry, version) {
  if (typeof version !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) || version.length > 32)
    throw Error("REGISTRY_VERSION");
  if (registry === "marketplace")
    return "https://marketplace.visualstudio.com/_apis/public/gallery/publishers/armotusitio/vsextensions/persistivo/" + version + "/vspackage";
  if (registry === "open-vsx")
    return "https://open-vsx.org/api/armotusitio/persistivo/" + version + "/file/armotusitio.persistivo-" + version + ".vsix";
  throw Error("REGISTRY_DESTINATION");
}

function trustedRedirect(registry, url) {
  const host = url.hostname;
  return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash &&
    (registry === "marketplace" ? host === "marketplace.visualstudio.com" || host.endsWith(".vsassets.io") :
      host === "open-vsx.org" || host.endsWith(".open-vsx.org") || host === "openvsx.eclipsecontent.org" ||
      host === "openvsx.blob.core.windows.net" || host === "openvsx.azureedge.net" || host === "storage.googleapis.com");
}

/** Hashes the package bytes. The Marketplace serves gzip even when identity is
 * requested; the digest is then taken over the decompressed VSIX, and both the
 * transferred and decompressed sizes stay bounded. Other encodings are refused. */
async function bodyDigest(body, encoding, length) {
  const coding = encoding === null ? "identity" : encoding.trim().toLowerCase();
  if (coding !== "identity" && coding !== "gzip") {
    await body.cancel();
    throw Error("REGISTRY_HTTP_REJECTED");
  }
  let transferred = 0;
  const counted = Readable.fromWeb(body).pipe(new Transform({
    transform(chunk, _encoding, done) {
      transferred += chunk.byteLength;
      done(transferred > maxBytes ? Error("REGISTRY_ARTIFACT_LIMIT") : null, chunk);
    },
  }));
  const source = coding === "gzip" ? counted.pipe(createGunzip({ maxOutputLength: maxBytes })) : counted;
  const hash = createHash("sha256");
  let bytes = 0;
  try {
    for await (const chunk of source) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) throw Error("REGISTRY_ARTIFACT_LIMIT");
      hash.update(chunk);
    }
  } catch (error) {
    counted.destroy();
    if (error?.message === "REGISTRY_ARTIFACT_LIMIT" || error?.code === "ERR_BUFFER_TOO_LARGE")
      throw Error("REGISTRY_ARTIFACT_LIMIT");
    throw Error("REGISTRY_HTTP_REJECTED");
  }
  if (!bytes) throw Error("REGISTRY_EMPTY_BODY");
  if (length !== null && Number(length) !== transferred) throw Error("REGISTRY_HTTP_REJECTED");
  return { sha256: hash.digest("hex"), bytes };
}

class NotVisible extends Error {}

/** fetch() transparently decodes gzip while keeping the content-encoding
 * header, so the bytes it yields are not the bytes the registry sent. This
 * transport never decodes; redirects stay manual for the trusted-host check. */
export function rawHttpsFetch(url, { method, headers, signal }) {
  return new Promise((resolvePromise, reject) => {
    const request = httpsRequest(url, { method, headers, signal }, (response) => {
      const responseHeaders = new Headers();
      for (const [name, value] of Object.entries(response.headers))
        if (typeof value === "string") responseHeaders.set(name, value);
      const status = response.statusCode ?? 0;
      const empty = status === 204 || status === 304;
      if (empty) response.resume();
      resolvePromise(new Response(empty ? null : Readable.toWeb(response), { status, headers: responseHeaders }));
    });
    request.on("error", reject);
    request.end();
  });
}

async function downloadDigest(registry, version, fetcher) {
  let url = new URL(registryPackageUrl(registry, version));
  const signal = AbortSignal.timeout(30000);
  for (let hop = 0; hop <= 5; hop++) {
    if (!trustedRedirect(registry, url)) throw Error("REGISTRY_REDIRECT_BLOCKED");
    let response;
    try {
      response = await fetcher(url.href, {
        method: "GET", redirect: "manual", signal,
        headers: { accept: "application/octet-stream", "accept-encoding": "identity" },
      });
    } catch {
      throw new NotVisible("REGISTRY_TRANSPORT_UNAVAILABLE");
    }
    if (redirects.has(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || hop === 5) throw Error("REGISTRY_REDIRECT_BLOCKED");
      url = new URL(location, url);
      continue;
    }
    if (response.status !== 200) {
      await response.body?.cancel();
      if (response.status === 404 || response.status === 429 || response.status >= 500)
        throw new NotVisible("REGISTRY_NOT_VISIBLE");
      throw Error("REGISTRY_HTTP_REJECTED");
    }
    if (!response.body) throw Error("REGISTRY_EMPTY_BODY");
    const length = response.headers.get("content-length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
      await response.body.cancel();
      throw Error("REGISTRY_ARTIFACT_LIMIT");
    }
    return bodyDigest(response.body, response.headers.get("content-encoding"), length);
  }
  throw Error("REGISTRY_REDIRECT_BLOCKED");
}

/** A duplicate upload is not a successful distribution receipt until the
 * publicly downloadable exact version matches the qualified artifact bytes. */
export async function verifyRegistryArtifact(registry, version, expectedSha256, {
  fetcher = rawHttpsFetch, sleep = delay, attempts = 6,
} = {}) {
  if (typeof expectedSha256 !== "string" || !/^[a-f0-9]{64}$/.test(expectedSha256))
    throw Error("REGISTRY_EXPECTED_SHA");
  registryPackageUrl(registry, version);
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 6)
    throw Error("REGISTRY_ATTEMPTS");
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const observed = await downloadDigest(registry, version, fetcher);
      if (observed.sha256 !== expectedSha256) throw Error("REGISTRY_ARTIFACT_MISMATCH");
      return { schemaVersion: 1, kind: "persistivo-distribution-receipt", registry,
        publisher: "armotusitio", extension: "persistivo", version,
        artifactSha256: observed.sha256, bytes: observed.bytes, result: "PASS",
        verifiedAt: new Date().toISOString() };
    } catch (error) {
      if (!(error instanceof NotVisible) || attempt === attempts) throw error;
      await sleep(15000);
    }
  }
  throw Error("REGISTRY_NOT_VISIBLE");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [registry, version, sha256, ...extra] = process.argv.slice(2);
  if (extra.length) throw Error("Usage: verify-registry-artifact REGISTRY VERSION SHA256");
  console.log(JSON.stringify(await verifyRegistryArtifact(registry, version, sha256), null, 2));
}
