import type { State } from "../../ui/src/panel.js";
import { actionView, type View } from "../../ui/src/product-navigation.js";
import { operationActions } from "../../ui/src/actions.js";
import type { FindingTarget } from "../../adapters/src/finding-targets.js";
type ReviewState = Extract<State, { kind: "product" | "result" | "metadata" }>;
type SavedReview = {
  state: ReviewState;
  sources: readonly (FindingTarget | null)[];
};
export function reviewView(state: State): View | undefined {
  if (state.kind === "result") return "migrations";
  if (state.kind !== "product" && state.kind !== "metadata") return;
  const action =
    state.kind === "product" ? state.result.action : state.metadata.kind;
  if (action === "onboarding") return "overview";
  if (action === "configureSource") return "environments";
  if (action === "manageCredential" || action === "removeReviewArchive")
    return "settings";
  const operation = operationActions.find((a) => a === action);
  return operation ? actionView(operation) : undefined;
}
/** A single-project, in-memory review cache. Never an approval, execution or resume token. */
export class ViewResults {
  private root: string | undefined;
  private binding: string | undefined;
  private results = new Map<View, SavedReview>();
  private latest: SavedReview | undefined;
  bind(root: string, binding: string) {
    if (root !== this.root || binding !== this.binding) {
      this.clear();
      this.root = root;
      this.binding = binding;
    }
  }
  remember(
    root: string,
    state: State,
    sources: readonly (FindingTarget | null)[],
  ) {
    if (
      this.root !== root ||
      (state.kind !== "result" &&
        state.kind !== "metadata" &&
        state.kind !== "product")
    )
      return;
    const view = reviewView(state);
    if (!view) return;
    const saved = { state, sources: [...sources] };
    this.results.set(view, saved);
    this.latest = saved;
  }
  get(root: string | undefined, view: View | "all") {
    if (!root || root !== this.root) return;
    return view === "all" || view === "overview"
      ? this.latest
      : this.results.get(view);
  }
  clear() {
    this.root = undefined;
    this.binding = undefined;
    this.latest = undefined;
    this.results.clear();
  }
}
