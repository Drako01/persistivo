// Opt-in integration fixture: only synthetic data, isolated disposable server,
// exact locally installed image, loopback TCP. Never connect to an existing DB.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { mkdtemp, realpath, mkdir, writeFile, readFile, chmod, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { captureM9Source } from "../../dist/packages/adapters/src/m9-source.js";
import { mongoshFileProgram } from "../../dist/packages/core/src/mongodb-runtime-policy.js";
import { isM9MetadataVersion } from "../../dist/packages/core/src/m9-engine-versions.js";

const [engine, version, digest, executable, approval, ...rest] = process.argv.slice(2);
const mongo = engine === "mongodb";
if ((!mongo && engine !== "sqlserver") || !isM9MetadataVersion(engine, version) ||
    !/^sha256:[a-f0-9]{64}$/.test(digest ?? "") || !executable || rest.length ||
    approval !== (mongo ? "--approve-owned-tls-fixture" : "--accept-developer-license-and-approve-owned-tls-fixture"))
  throw Error("M9_TLS_FIXTURE_USAGE");
if (process.platform !== "linux" || process.getuid() === 0) throw Error("M9_TLS_FIXTURE_LINUX_NONROOT");
const client = await realpath(executable);
const root = await realpath(await mkdtemp(join(tmpdir(), "persistivo-m9-tls-")));
const tls = join(root, "tls");
const nonce = randomBytes(16).toString("hex"), secret = "Aa9!" + randomBytes(24).toString("hex");
const reader = "Aa9!" + randomBytes(24).toString("hex");
const image = (mongo ? "docker.io/library/mongo@" : "mcr.microsoft.com/mssql/server@") + digest;
// SQL Server accepts strict TDS 8.0 only with a certificate naming its own host.
const fixtureHost = "persistivo-tls-fixture";
const hash = value => createHash("sha256").update(value).digest("hex");
const exec = promisify(execFile);
const run = async (bin, args, timeout = 30000) => {
  try {
    return (await exec(bin, args, {timeout, maxBuffer: 1024 * 1024, encoding:"utf8",
      env:{PATH:"/usr/bin:/bin",HOME:root,LANG:"C.UTF-8",LC_ALL:"C.UTF-8"},shell:false})).stdout.trim();
  } catch { throw Error("M9_TLS_FIXTURE_COMMAND_FAILED:" + bin); }
};
const docker = (args, timeout) => run("/usr/bin/docker", ["--host","unix:///run/docker.sock",...args], timeout);
const openssl = args => run("/usr/bin/openssl",args);
let id;
const port = await new Promise((resolve,reject)=>{
  const server=createServer();
  server.on("error",reject);
  server.listen(0,"127.0.0.1",()=>{const p=server.address().port;server.close(e=>e?reject(e):resolve(p));});
});
async function verify(running) {
  assert.match(id,/^[a-f0-9]{64}$/);
  const [d]=JSON.parse(await docker(["container","inspect",id]));
  assert.equal(d.Id,id);
  assert.equal(d.Config.Labels["persistivo.tls-fixture"],nonce);
  assert.equal(d.Config.Image,image);
  assert.equal(d.HostConfig.Privileged,false);
  assert.equal(d.State.Running,running);
  const bindings=d.HostConfig.PortBindings;
  assert.deepEqual(Object.keys(bindings),[mongo?"27017/tcp":"1433/tcp"]);
  assert.deepEqual(Object.values(bindings)[0],[{HostIp:"127.0.0.1",HostPort:String(port)}]);
}
async function ownedInput(args, input, timeout=30000) {
  await verify(true);
  return new Promise((resolve,reject)=>{
    const child=spawn("/usr/bin/docker",["--host","unix:///run/docker.sock","container","exec","-i",id,...args],
      {shell:false,env:{PATH:"/usr/bin:/bin",HOME:root,LANG:"C.UTF-8"},stdio:["pipe","pipe","pipe"]});
    let output="",size=0;
    const timer=setTimeout(()=>child.kill("SIGKILL"),timeout);
    child.stdout.on("data",chunk=>{size+=chunk.length;if(size>1048576)child.kill("SIGKILL");else output+=chunk.toString();});
    child.stderr.resume();
    child.on("error",()=>{clearTimeout(timer);reject(Error("M9_TLS_FIXTURE_PROCESS"));});
    child.on("close",code=>{clearTimeout(timer);code===0?resolve(output.trim()):reject(Error("M9_TLS_FIXTURE_NATIVE"));});
    child.stdin.on("error",()=>{});
    child.stdin.end(input);
  });
}
const mongoAdmin = program => ownedInput(["/usr/bin/mongosh","--nodb","--norc","--quiet","--file","/dev/stdin"],
  mongoshFileProgram('const conn=new Mongo("mongodb://127.0.0.1:27017/?directConnection=true&tls=true&tlsCAFile=/tmp/persistivo-tls/ca.pem");const admin=conn.getDB("admin");'+program));
const sqlAdmin = program => ownedInput(["/bin/sh","-ec",'IFS= read -r SQLCMDPASSWORD; export SQLCMDPASSWORD; exec /opt/mssql-tools18/bin/sqlcmd -S 127.0.0.1,1433 -U sa -d master -N -C -b -r1 -l 3 -t 20 -h -1 -W -x'],
  secret+"\nSET NOCOUNT ON;\n"+program+"\nGO\n");
try {
  const [observedImage]=JSON.parse(await docker(["image","inspect",image]));
  assert.ok(observedImage.RepoDigests.some(ref=>ref.endsWith("@"+digest)));
  await mkdir(tls,{mode:0o700});
  await openssl(["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-sha256","-subj","/CN=Persistivo fixture CA",
    "-addext","basicConstraints=critical,CA:TRUE","-addext","keyUsage=critical,keyCertSign,cRLSign",
    "-keyout",join(root,"ca.key"),"-out",join(tls,"ca.pem")]);
  await openssl(["req","-newkey","rsa:2048","-nodes","-subj","/CN="+fixtureHost,"-keyout",join(tls,"server.key"),"-out",join(root,"server.csr")]);
  await writeFile(join(root,"extensions.cnf"),"basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nsubjectAltName=DNS:"+fixtureHost+",IP:127.0.0.1\nextendedKeyUsage=serverAuth\n");
  await openssl(["x509","-req","-in",join(root,"server.csr"),"-CA",join(tls,"ca.pem"),"-CAkey",join(root,"ca.key"),"-CAcreateserial","-days","1","-sha256","-extfile",join(root,"extensions.cnf"),"-out",join(tls,"server.pem")]);
  await openssl(["verify","-purpose","sslserver","-verify_ip","127.0.0.1","-CAfile",join(tls,"ca.pem"),join(tls,"server.pem")]);
  await assert.rejects(openssl(["verify","-verify_ip","127.0.0.2","-CAfile",join(tls,"ca.pem"),join(tls,"server.pem")]));
  await writeFile(join(tls,"mongo.pem"),Buffer.concat([await readFile(join(tls,"server.pem")),await readFile(join(tls,"server.key"))]));
  // Parent remains private. Copied fixture certs are readable to the container's unprivileged user.
  await chmod(tls,0o755);
  for(const name of ["ca.pem","server.pem","server.key","mongo.pem"])await chmod(join(tls,name),0o644);
  const args=["container","create","--pull","never","--name","persistivo-tls-"+nonce,"--label","persistivo.tls-fixture="+nonce,"--hostname",fixtureHost,
    "--publish","127.0.0.1:"+port+":"+(mongo?27017:1433),"--memory","2g","--cpus","2","--restart","no","--log-driver","none"];
  if(mongo)args.push(image,"mongod","--bind_ip_all","--auth","--tlsMode","requireTLS","--tlsCertificateKeyFile","/tmp/persistivo-tls/mongo.pem","--tlsCAFile","/tmp/persistivo-tls/ca.pem","--tlsAllowConnectionsWithoutCertificates","--wiredTigerCacheSizeGB","0.25");
  else {
    await writeFile(join(tls,"mssql.conf"),"[network]\ntlscert = /tmp/persistivo-tls/server.pem\ntlskey = /tmp/persistivo-tls/server.key\nforceencryption = 1\ntlsprotocols = 1.2\n");
    await chmod(join(tls,"mssql.conf"),0o644);
    args.push("--env","ACCEPT_EULA=Y","--env","MSSQL_PID=Developer","--env","MSSQL_MEMORY_LIMIT_MB=1024",
      "--env","MSSQL_SA_PASSWORD="+secret,image);
  }
  id=await docker(args);
  await verify(false);
  await docker(["cp",tls,id+":/tmp/persistivo-tls"]);
  if(!mongo)await docker(["cp",join(tls,"mssql.conf"),id+":/var/opt/mssql/mssql.conf"]);
  await verify(false);
  await docker(["container","start",id]);
  let ready=false,lastProbe="none";
  for(let i=0;i<45&&!ready;i++){
    try{
      const output=mongo?await mongoAdmin('print((await admin.runCommand({ping:1})).ok);'):await sqlAdmin("SELECT CONVERT(varchar(32),SERVERPROPERTY('ProductVersion'));");
      ready=output===(mongo?"1":version);
      if(!ready)lastProbe="unexpected readiness output length "+output.length;
    }catch(error){lastProbe=error.message;}
    if(!ready)await new Promise(r=>setTimeout(r,1000));
  }
  assert.ok(ready,"native server ready ("+lastProbe+")");
  if(mongo){
    await mongoAdmin('await admin.createUser({user:"bootstrap",pwd:'+JSON.stringify(secret)+',roles:["root"]});');
    await mongoAdmin('await admin.auth("bootstrap",'+JSON.stringify(secret)+');const db=conn.getDB("fixturedb");'+
      'await db.createCollection("private_orders",{validator:{$jsonSchema:{bsonType:"object",required:["amount"],properties:{amount:{bsonType:"int"}}}}});'+
      'await db.private_orders.createIndex({amount:1});await db.private_orders.insertOne({amount:Int32(1),secret:"persistivo-private-canary"});'+
      'await db.createRole({role:"metadata_only",privileges:[{resource:{db:"fixturedb",collection:""},actions:["listCollections","listIndexes"]}],roles:[]});'+
      'await db.createUser({user:"metadata_reader",pwd:'+JSON.stringify(reader)+',roles:["metadata_only"]});');
  }else{
    await sqlAdmin("CREATE DATABASE fixturedb;");
    await sqlAdmin("CREATE LOGIN metadata_reader WITH PASSWORD=N'"+reader+"';\nGO\nUSE fixturedb;\nGO\nCREATE USER metadata_reader FOR LOGIN metadata_reader; GRANT VIEW DEFINITION TO metadata_reader; CREATE TABLE dbo.private_parent(id int PRIMARY KEY); CREATE TABLE dbo.private_orders(id int PRIMARY KEY,parent_id int REFERENCES dbo.private_parent(id),secret nvarchar(80)); INSERT dbo.private_parent VALUES(1); INSERT dbo.private_orders VALUES(1,1,N'persistivo-private-canary'); CREATE INDEX amount_idx ON dbo.private_orders(parent_id); ALTER TABLE dbo.private_orders WITH NOCHECK ADD CONSTRAINT private_untrusted CHECK(id>0); ALTER INDEX amount_idx ON dbo.private_orders DISABLE;");
  }
  const certificate=await readFile(join(tls,mongo?"ca.pem":"server.pem"));
  await writeFile(join(root,"certificate.pem"),certificate,{flag:"wx"});
  const profile={schemaVersion:1,kind:"persistivo-m9-metadata-source",engine,version,ip:"127.0.0.1",port,database:"fixturedb",scope:mongo?"fixturedb":"dbo",role:"metadata_reader",certificateFile:"certificate.pem",certificateSha256:hash(certificate),clientSha256:hash(await readFile(client))};
  const profileFile="source.json";
  await writeFile(join(root,profileFile),JSON.stringify(profile));
  let approvals=0, credentials=0;
  const options={root,profileFile,client,current:()=>true,signal:new AbortController().signal,
    approve:async review=>{assert.equal(review.phase,"connect");assert.equal(review.details.metadataOnly,true);assert.equal(review.details.ip,"127.0.0.1");assert.equal(review.details.port,port);assert.match(review.digest,/^[a-f0-9]{64}$/);approvals++;return true;},
    password:async key=>{assert.match(key,/^persistivo\.m9\.[a-f0-9]{64}$/);credentials++;return reader;}};
  const result=await captureM9Source(options);
  assert.equal(result.readOnlyVerified,true);assert.equal(result.release,"INCONCLUSIVE");
  assert.equal(result.snapshot.coverage,"partial");
  assert.equal(mongo?result.snapshot.collections.length:result.snapshot.objects.length,mongo?1:2);
  if(!mongo){
    assert.ok(result.snapshot.objects.some(o=>o.riskCodes.includes("SQLSERVER_INDEX_DISABLED")));
    assert.ok(result.snapshot.objects.some(o=>o.riskCodes.includes("SQLSERVER_CONSTRAINT_UNTRUSTED")));
  }
  assert.doesNotMatch(JSON.stringify(result),/private_orders|private-canary|metadata_reader|fixturedb/);
  assert.ok(!JSON.stringify(result).includes(reader));
  assert.equal(approvals,1);assert.equal(credentials,1);
  await assert.rejects(captureM9Source({...options,approve:async()=>false,password:async()=>{throw Error("UNEXPECTED_CREDENTIAL_REQUEST");}}),/M9_SOURCE_DENIED/);
  await assert.rejects(captureM9Source({...options,password:async()=>"wrong-password"}));
  await writeFile(join(root,profileFile),JSON.stringify({...profile,certificateSha256:"0".repeat(64)}));
  await assert.rejects(captureM9Source(options),/CERTIFICATE_CHANGED/);
  await writeFile(join(root,profileFile),JSON.stringify(profile));
  // Grant a real extra data-read privilege: metadata guard must reject it.
  if(mongo)await mongoAdmin('await admin.auth("bootstrap",'+JSON.stringify(secret)+');await conn.getDB("fixturedb").grantRolesToUser("metadata_reader",["read"]);');
  else await sqlAdmin("USE fixturedb;\nGO\nGRANT SELECT ON dbo.private_orders TO metadata_reader;");
  await assert.rejects(captureM9Source(options));
  console.log("M9_"+engine.toUpperCase()+"_TLS_SOURCE_REAL=PASS");
}finally{
  if(id){
    const [d]=JSON.parse(await docker(["container","inspect",id]));
    assert.equal(d.Id,id);assert.equal(d.Config.Labels["persistivo.tls-fixture"],nonce);assert.equal(d.Config.Image,image);
    await docker(["container","rm","-f","-v",id]);
    assert.equal(await docker(["container","ls","-a","--no-trunc","--filter","id="+id,"--format","{{.ID}}"]),"");
  }
  await rm(root,{recursive:true,force:true});
}
