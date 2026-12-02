import test from "node:test";
import assert from "node:assert/strict";
import { operationActions } from "../dist/packages/ui/src/actions.js";
import { views, actionView, viewLabel, viewDescription, navigationCopy } from "../dist/packages/ui/src/product-navigation.js";
import { render } from "../dist/packages/ui/src/panel.js";

test("every operation maps to a known product section",()=>{
 for(const action of operationActions)assert.ok(views.includes(actionView(action)),action);
 for(const view of views)assert.ok(operationActions.some(action=>actionView(action)===view),view);
});
for(const locale of ["en","es-AR","pt-BR"]){
 test("localized navigation and filtering contract "+locale,()=>{
  const html=render(locale,{kind:"idle"},"a".repeat(32));
  for(const view of views){
   assert.ok(viewLabel(locale,view));assert.ok(viewDescription(locale,view));assert.ok(html.includes(viewDescription(locale,view)));
   assert.ok(html.includes('data-filter="'+view+'"'),view);
  }
  for(const action of operationActions)assert.ok(html.includes('data-view="'+actionView(action)+'" data-action="'+action+'"'),action);
  assert.ok(html.includes('id="operation-search"'));
  assert.ok(html.includes(navigationCopy(locale).search));
  assert.ok(html.includes('aria-pressed="true"'));
  assert.ok(html.includes("default-src 'none'"));
 });
}
