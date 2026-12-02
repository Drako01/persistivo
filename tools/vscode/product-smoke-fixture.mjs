import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
/** New, isolated workspace only; never write into the operator's actual project. */
export async function writeProductSmokeFixture(workspace){
 const migrations=join(workspace,"migrations");
 await mkdir(migrations);
 await writeFile(join(workspace,"persistivo-engine.json"),JSON.stringify({schemaVersion:1,engine:"sqlite",version:"3.49.1",directory:"migrations",mode:"offline"})+"\n",{flag:"wx",mode:0o600});
 await writeFile(join(migrations,"001_init.sql"),"CREATE TABLE items (id INTEGER PRIMARY KEY);\n",{flag:"wx",mode:0o600});
 await writeFile(join(migrations,"002_drop.sql"),"DROP TABLE items;\n",{flag:"wx",mode:0o600});
}
