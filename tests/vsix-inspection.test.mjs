import assert from "node:assert/strict";
import {test} from "node:test";
import {inspectVsix,createSbom} from "../tools/release/inspect-vsix.mjs";
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function zip(entries){
 const local=[],central=[];let offset=0;
 for(const [name,value] of entries){
  const n=Buffer.from(name),v=Buffer.from(value),h=Buffer.alloc(30),c=Buffer.alloc(46),crc=crc32(v);
  h.writeUInt32LE(0x04034b50);h.writeUInt32LE(crc,14);h.writeUInt32LE(v.length,18);h.writeUInt32LE(v.length,22);h.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt32LE(crc,16);c.writeUInt32LE(v.length,20);c.writeUInt32LE(v.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  local.push(h,n,v);central.push(c,n);offset+=h.length+n.length+v.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,directory,end]);
}
const files=["[Content_Types].xml","extension.vsixmanifest","extension/package.json","extension/extension.cjs","extension/LICENSE","extension/README.md","extension/package.nls.json","extension/package.nls.es.json","extension/package.nls.pt-br.json","extension/branding/assets/persistivo-icon-256.png","extension/branding/assets/persistivo-activity-bar.svg","extension/dist/packages/extension/src/host.js"];
const manifest={name:"persistivo",publisher:"armotusitio",version:"0.1.0-dev",main:"./extension.cjs",license:"MIT"};
const fixture=()=>files.map(n=>[n,n.endsWith("/package.json")?JSON.stringify(manifest):"synthetic"]);
test("VSIX inspection inventories exact bytes without granting publication or release",()=>{
 const r=inspectVsix(zip(fixture()));assert.equal(r.files.length,files.length);assert.equal(r.release,"INCONCLUSIVE");assert.equal(r.publicationAuthorized,false);
 const sbom=createSbom(r);assert.equal(sbom.bomFormat,"CycloneDX");assert.equal(sbom.components.length,files.length);assert.equal(sbom.metadata.component.hashes[0].content,r.artifactSha256);
});
for(const name of ["extension/.env","extension/fixtures/secret.sql","extension/../evil","extension/node_modules/x/index.js","extension/dist/packages/core/src/malicious.ts"])test("VSIX denies unexpected entry "+name,()=>assert.throws(()=>inspectVsix(zip([...fixture(),[name,"secret"]]))));
test("VSIX rejects duplicate/missing entries, CRC mutation, dependencies and foreign publisher",()=>{
 assert.throws(()=>inspectVsix(zip([...fixture(),fixture()[0]])));assert.throws(()=>inspectVsix(zip(fixture().slice(1))));
 const b=zip(fixture());b[30+files[0].length]^=1;assert.throws(()=>inspectVsix(b));
 for(const patch of [{publisher:"other"},{dependencies:{evil:"1.0.0"}}])assert.throws(()=>inspectVsix(zip(fixture().map(([n,v])=>[n,n.endsWith("/package.json")?JSON.stringify({...manifest,...patch}):v]))));
});
