import { buildOfflineEvidence } from "../../core/src/offline-evidence.js";
import {
  evidenceMarkdown,
  evidenceJUnit,
} from "../../core/src/evidence-formats.js";
import type { PreviewAction } from "../../ui/src/actions.js";
import type { Report } from "../../ui/src/panel.js";
export function previewEvidence(
  action: PreviewAction,
  report: Report,
): { content: string; language: string } {
  const evidence = buildOfflineEvidence(report);
  if (action === "previewJson")
    return {
      content: JSON.stringify(evidence, null, 2) + "\n",
      language: "json",
    };
  if (action === "previewMarkdown")
    return { content: evidenceMarkdown(evidence), language: "markdown" };
  return { content: evidenceJUnit(evidence), language: "xml" };
}
