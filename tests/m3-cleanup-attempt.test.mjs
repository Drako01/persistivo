import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCleanupAttempt, reviewCleanupAttempt } from "../dist/packages/adapters/src/cleanup-attempt.js";

const binding={runId:"a".repeat(32),receiptSha256:"b".repeat(64),parentChainSha256:"c".repeat(64),approvalSha256:"d".repeat(64)};
test("cleanup intent persists before effects and unknown outcomes forbid continuation",async()=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),"m3-cleanup-"));
  try{
    const attempt=await createCleanupAttempt(root,binding);
    await assert.rejects(attempt.remove("file","e".repeat(64),async()=>{
      const review=await reviewCleanupAttempt(root,binding.runId,attempt.attemptId);
      assert.equal(review.pending,true);
      throw Error("cancel");
    },async()=>false),/cancel/);
    const review=await reviewCleanupAttempt(root,binding.runId,attempt.attemptId);
    assert.equal(review.uncertain,true);
    assert.equal(review.completed,false);
    assert.equal(review.cleanupAuthorized,false);
    await assert.rejects(attempt.finish("CLEANED"),/BLOCKED/);
    const next=await createCleanupAttempt(root,binding);
    await next.remove("file","e".repeat(64),async()=>{},async()=>true);
    const finished=await next.finish("CLEANED");
    assert.equal((await reviewCleanupAttempt(root,binding.runId,next.attemptId)).chainSha256,finished.cleanupChainSha256);
    const artifact=(await readdir(root)).find(n=>n.includes(next.attemptId)&&n.endsWith("-02.json"));
    await writeFile(join(root,artifact),"{}");
    await assert.rejects(reviewCleanupAttempt(root,binding.runId,next.attemptId));
  }finally{await rm(root,{recursive:true,force:true});}
});
