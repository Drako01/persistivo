import type { Locale } from "./i18n.js";
import { controlCopy } from "./product-controls.js";
const phases = [
  "provision",
  "execute",
  "dns",
  "connect",
  "cleanup",
  "restore",
] as const;
type Phase = (typeof phases)[number];
export type ApprovalView = {
  phase: Phase;
  digest: string;
  expiresAt: number;
  hashes: readonly { label: string; digest: string }[];
  limits: readonly { label: string; value: number }[];
  scope: "source" | "owned";
};
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const sha = (v: unknown): v is string =>
  typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const hashKeys = [
  "planSha256",
  "sourceSha256",
  "projectSha256",
  "fixtureSha256",
  "provisionSha256",
  "targetSha256",
  "configSha256",
  "daemonSha256",
  "profileSha256",
  "caSha256",
  "clientSha256",
  "programSha256",
  "chainSha256",
  "ownershipSha256",
  "parentExecutionSha256",
  "baselineSha256",
  "originSha256",
  "destinationSha256",
] as const;
const limitKeys = [
  "seconds",
  "diskBytes",
  "memoryBytes",
  "maxStatements",
  "maxRows",
] as const;
/** A strictly bounded, display-only projection. Raw plan, SQL, endpoint, credentials and native target IDs never enter it. */
export function projectApproval(
  value: unknown,
  override?: Phase,
): ApprovalView | undefined {
  const r = record(value),
    phase =
      override ??
      (r.phase === "execute" &&
      record(r.details).operation === "independent-restore"
        ? "restore"
        : phases.find((p) => p === r.phase));
  if (
    !phase ||
    !sha(r.digest) ||
    typeof r.expiresAt !== "number" ||
    !Number.isSafeInteger(r.expiresAt) ||
    r.expiresAt <= 0 ||
    r.expiresAt > 8640000000000000
  )
    return;
  const details = record(r.details),
    limits = record(details.limits);
  const hashes = hashKeys.flatMap((label) => {
    const digest = details[label];
    return sha(digest) ? [{ label, digest }] : [];
  });
  const boundedLimits = limitKeys.flatMap((label) => {
    const value = limits[label];
    return typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0
      ? [{ label, value }]
      : [];
  });
  return {
    phase,
    digest: r.digest,
    expiresAt: r.expiresAt,
    hashes,
    limits: boundedLimits,
    scope: phase === "dns" || phase === "connect" ? "source" : "owned",
  };
}
export const approvalCopy = {
  en: {
    heading: "Exact pending approval",
    digest: "Review SHA-256",
    expires: "Approval expires at",
    source: "Read-only metadata source",
    owned: "Owned disposable rehearsal or cleanup",
    notice:
      "Inspect the full native review and type its exact digest in the VS Code prompt. This panel does not authorize execution.",
    expired: "Review expired; no approval is valid.",
    active: "Awaiting native confirmation",
    cancelled: "Cancellation requested; do not approve.",
  },
  "es-AR": {
    heading: "Aprobación exacta pendiente",
    digest: "SHA-256 de revisión",
    expires: "Vencimiento de la aprobación",
    source: "Fuente de metadatos de solo lectura",
    owned: "Ensayo descartable propio o limpieza",
    notice:
      "Inspeccioná la revisión nativa completa y escribí su digest exacto en el diálogo de VS Code. Este panel no autoriza la ejecución.",
    expired: "Revisión vencida; ninguna aprobación es válida.",
    active: "Esperando confirmación nativa",
    cancelled: "Cancelación solicitada; no apruebes.",
  },
  "pt-BR": {
    heading: "Aprovação exata pendente",
    digest: "SHA-256 da revisão",
    expires: "Expiração da aprovação",
    source: "Fonte de metadados somente leitura",
    owned: "Ensaio descartável próprio ou limpeza",
    notice:
      "Inspecione a revisão nativa completa e digite seu digest exato no diálogo do VS Code. Este painel não autoriza a execução.",
    expired: "Revisão expirada; nenhuma aprovação é válida.",
    active: "Aguardando confirmação nativa",
    cancelled: "Cancelamento solicitado; não autorize.",
  },
} as const;
export function renderApproval(
  locale: Locale,
  review: ApprovalView,
  escape: (value: string) => string,
  cancelled = false,
) {
  const t = approvalCopy[locale],
    phase = controlCopy[locale][review.phase];
  return (
    '<section class="approval-review" aria-label="' +
    escape(t.heading) +
    '"><h3>' +
    escape(t.heading) +
    "</h3><p>" +
    escape(phase) +
    " · " +
    escape(t[review.scope]) +
    "</p><dl><dt>" +
    escape(t.digest) +
    "</dt><dd><code>" +
    escape(review.digest) +
    "</code></dd><dt>" +
    escape(t.expires) +
    '</dt><dd><time datetime="' +
    new Date(review.expiresAt).toISOString() +
    '">' +
    escape(new Date(review.expiresAt).toLocaleString(locale)) +
    "</time></dd>" +
    review.hashes
      .map(
        (x) =>
          "<dt>" +
          escape(x.label) +
          "</dt><dd><code>" +
          escape(x.digest) +
          "</code></dd>",
      )
      .join("") +
    review.limits
      .map(
        (x) =>
          "<dt>" +
          escape(x.label) +
          "</dt><dd>" +
          x.value.toLocaleString(locale) +
          "</dd>",
      )
      .join("") +
    '</dl><p role="status" data-approval-expiry="' +
    review.expiresAt +
    '" data-expired-label="' +
    escape(t.expired) +
    '" data-active-label="' +
    escape(cancelled ? t.cancelled : t.active) +
    '">' +
    escape(
      cancelled
        ? t.cancelled
        : Date.now() >= review.expiresAt
          ? t.expired
          : t.active,
    ) +
    "</p><p>" +
    escape(t.notice) +
    "</p></section>"
  );
}
