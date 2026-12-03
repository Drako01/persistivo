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

test("cleanup cannot finish or start another deletion while its first effect is pending",async()=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),"m3-cleanup-overlap-"));
  try {
    const attempt=await createCleanupAttempt(root,binding);
    let started,release;
    const ready=new Promise(resolve=>started=resolve),gate=new Promise(resolve=>release=resolve);
    const work=attempt.remove("file","e".repeat(64),async()=>{started();await gate;},async()=>true);
    await ready;
    await assert.rejects(attempt.remove("file","f".repeat(64),async()=>{},async()=>true),/BLOCKED/);
    await assert.rejects(attempt.finish("CLEANED"),/BLOCKED/);
    release();await work;
    await attempt.finish("CLEANED");
    assert.equal((await reviewCleanupAttempt(root,binding.runId,attempt.attemptId)).completed,true);
  }finally{await rm(root,{recursive:true,force:true});}
});

test("offline cleanup projection binds parent chain without granting authority",async()=>{
  const {attachCleanupReview}=await import("../dist/packages/adapters/src/cleanup-review-projection.js");
  const root=await mkdtemp(join(await realpath(tmpdir()),"m3-cleanup-projection-"));
  try {
    const attempt=await createCleanupAttempt(root,binding);
    await attempt.finish("PARTIAL");
    const good=await attachCleanupReview(root,{runId:binding.runId,chainSha256:binding.parentChainSha256,residual:true});
    assert.equal(good.cleanupReviewStatus,"BOUND");
    assert.equal(good.cleanupAttempts.length,1);
    assert.equal(good.residual,true);
    assert.equal(good.cleanupAuthorized,false);
    const wrong=await attachCleanupReview(root,{runId:binding.runId,chainSha256:"f".repeat(64)});
    assert.equal(wrong.cleanupReviewStatus,"UNBOUND");
    assert.deepEqual(wrong.cleanupAttempts,[]);
  }finally{await rm(root,{recursive:true,force:true});}
});
