// The official images start a temporary socket-only server during initialization.
// An authenticated SELECT 1 alone is not proof that the final server is ready.
export async function waitForServerSource(
  probe,
  port,
  {
    timeoutMs = 90000,
    intervalMs = 500,
    now = Date.now,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = {},
) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("TLS_FIXTURE_INVALID_PORT");
  const deadline = now() + timeoutMs;
  let observation = "NO_RESPONSE";
  while (now() < deadline) {
    try {
      const raw = await probe(Math.min(3000, deadline - now()));
      // Both engines report numeric global skip_networking and port.
      // Bootstrap instances must never qualify even if socket auth succeeds.
      if (raw.trim() === "0\t" + port && now() < deadline) return;
      observation = "NOT_FINAL_SERVER";
    } catch {
      observation = "PROBE_FAILED";
    }
    const remaining = deadline - now();
    if (remaining > 0) await sleep(Math.min(intervalMs, remaining));
  }
  throw Error("TLS_FIXTURE_NOT_READY: " + observation);
}
