import {dataMount,socketMount,runtimeTmpfs,runtimeMounts,type RuntimeConfig,imageId} from "../../core/src/runtime-contract.js";
import {sha256} from "../../core/src/rehearsal-contract.js";
export const fixtureProgram=[
  {id:"setup",sql:"CREATE ROLE persistivo_fixture NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION; CREATE SCHEMA persistivo_fixture AUTHORIZATION persistivo_fixture; SET ROLE persistivo_fixture; CREATE TABLE persistivo_fixture.orders (id integer PRIMARY KEY, amount integer NOT NULL CHECK (amount >= 0), reference text); INSERT INTO persistivo_fixture.orders VALUES (1,10,NULL),(2,20,NULL),(3,30,'fixed'),(4,40,'fixed');",expected:""},
  {id:"baseline",sql:"SET ROLE persistivo_fixture; SELECT count(*),sum(amount),count(*) FILTER (WHERE reference IS NULL) FROM persistivo_fixture.orders;",expected:"4|100|2"},
  {id:"rollback",sql:"BEGIN; SET LOCAL ROLE persistivo_fixture; ALTER TABLE persistivo_fixture.orders ADD COLUMN transient integer; DELETE FROM persistivo_fixture.orders WHERE id=1; ROLLBACK; SET ROLE persistivo_fixture; SELECT count(*),sum(amount),(SELECT count(*) FROM information_schema.columns WHERE table_schema='persistivo_fixture' AND table_name='orders' AND column_name='transient') FROM persistivo_fixture.orders;",expected:"4|100|0"},
  {id:"backfill",sql:"SET ROLE persistivo_fixture; UPDATE persistivo_fixture.orders SET reference='synthetic' WHERE reference IS NULL; ALTER TABLE persistivo_fixture.orders ALTER COLUMN reference SET NOT NULL; SELECT count(*),sum(amount),count(*) FILTER (WHERE reference IS NULL) FROM persistivo_fixture.orders;",expected:"4|100|0"},
  {id:"preservation",sql:"SET ROLE persistivo_fixture; SELECT count(*) FROM persistivo_fixture.orders WHERE (id,amount) IN ((1,10),(2,20),(3,30),(4,40));",expected:"4"}
] as const;
export function startupCommand(config:RuntimeConfig){
  return "initdb -D "+dataMount+" -U postgres --auth-local=trust --auth-host=reject --no-locale --encoding=UTF8 >/dev/null && exec postgres -D "+dataMount+" -c listen_addresses='' -c unix_socket_directories="+socketMount+" -c statement_timeout="+config.budgets.statementSeconds*1000+" -c lock_timeout="+config.budgets.lockSeconds*1000+" -c shared_buffers=16MB -c max_connections=10 -c logging_collector=off";
}
export function createArguments(config:RuntimeConfig,image:string,nonce:string){
  const tmp=runtimeTmpfs(config);
  return ["container","create","--pull","never","--network","none","--read-only","--user","999:999",
    "--cap-drop","ALL","--security-opt","no-new-privileges=true","--ipc","private","--cgroupns","private",
    "--pids-limit","64","--memory",config.budgets.memoryMiB+"m","--memory-swap",config.budgets.memoryMiB+"m",
    "--cpus",(config.budgets.cpuMillis/1000).toFixed(3),"--shm-size","16m","--restart","no","--log-driver","none",
    "--stop-timeout","5","--label","com.armotusitio.persistivo.owner="+sha256(nonce),
    ...runtimeMounts.flatMap(p=>["--tmpfs",p+":"+tmp[p]]),"--entrypoint","/bin/sh",imageId(image),"-ec",startupCommand(config)];
}
export function psqlArguments(id:string,sql:string){
  return ["container","exec",sha256(id),"psql","-X","-w","-q","-A","-t","-v","ON_ERROR_STOP=1","-h",socketMount,"-U","postgres","-d","postgres","-c",sql];
}
