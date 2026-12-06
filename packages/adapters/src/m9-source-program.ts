import type { M9Source } from "../../core/src/m9-source-contract.js";
import { parseM9Source } from "../../core/src/m9-source-contract.js";
import { isIP } from "node:net";
import { mongoshFileProgram } from "../../core/src/mongodb-runtime-policy.js";

// SQL Server 2022+ derives these granular metadata permissions from
// VIEW DEFINITION; none of them reads data.
const viewDefinition = [
  "VIEW DEFINITION",
  "VIEW SECURITY DEFINITION",
  "VIEW PERFORMANCE DEFINITION",
];
const sqlList = (values: readonly string[]) =>
  values.map((v) => "'" + v + "'").join(",");
// Fixed catalog-only program. The caller may never supply SQL or shell source.
export function sqlServerMetadataProgram(p: M9Source) {
  p = parseM9Source(p);
  if (p.engine !== "sqlserver") throw Error("M9_SOURCE_ENGINE");
  const q = (s: string) => "N'" + s.replaceAll("'", "''") + "'";
  const scope = q(p.scope),
    database = q(p.database),
    role = q(p.role),
    version = q(p.version);
  const guard =
    "SET NOCOUNT ON; SET XACT_ABORT ON; SET LOCK_TIMEOUT 2000;\n" +
    "IF ISNULL(DB_NAME(),'')<>" +
    database +
    " OR ISNULL(ORIGINAL_LOGIN(),'')<>" +
    role +
    " OR ISNULL(USER_NAME(),'')<>" +
    role +
    " OR ISNULL(CONVERT(nvarchar(32),SERVERPROPERTY('ProductVersion')),'')<>" +
    version +
    " OR ISNULL(IS_SRVROLEMEMBER('sysadmin'),1)<>0 OR ISNULL(IS_MEMBER('db_owner'),1)<>0 THROW 50000,'METADATA_IDENTITY',1;\n" +
    "IF ISNULL(HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','VIEW DEFINITION'),0)<>1 THROW 50001,'METADATA_VISIBILITY',1;\n" +
    "IF EXISTS (SELECT 1 FROM sys.fn_my_permissions(NULL,'SERVER') WHERE permission_name NOT IN ('CONNECT SQL','VIEW ANY DATABASE')) THROW 50002,'METADATA_SERVER_PRIVILEGE',1;\n" +
    "IF EXISTS (SELECT 1 FROM sys.fn_my_permissions(NULL,'DATABASE') WHERE permission_name NOT IN (" +
    sqlList([
      "CONNECT",
      ...viewDefinition,
      "VIEW ANY COLUMN MASTER KEY DEFINITION",
      "VIEW ANY COLUMN ENCRYPTION KEY DEFINITION",
    ]) +
    ")) THROW 50003,'METADATA_DB_PRIVILEGE',1;\n" +
    "IF EXISTS (SELECT 1 FROM sys.schemas s CROSS APPLY sys.fn_my_permissions(QUOTENAME(s.name),'SCHEMA') p WHERE s.name NOT IN ('sys','INFORMATION_SCHEMA') AND p.permission_name NOT IN (" +
    sqlList(viewDefinition) +
    ")) THROW 50006,'METADATA_SCHEMA_PRIVILEGE',1;\n" +
    "IF EXISTS (SELECT 1 FROM sys.objects t JOIN sys.schemas s ON s.schema_id=t.schema_id CROSS APPLY sys.fn_my_permissions(QUOTENAME(s.name)+'.'+QUOTENAME(t.name),'OBJECT') p WHERE t.is_ms_shipped=0 AND t.type IN ('U','V','P','FN','IF','TF','FS','FT') AND p.permission_name NOT IN (" +
    sqlList(viewDefinition) +
    ")) THROW 50004,'METADATA_OBJECT_PRIVILEGE',1;\n";
  const table = "sys.tables t JOIN sys.schemas s ON s.schema_id=t.schema_id";
  const where = " WHERE s.name=" + scope;
  const sections = [
    [
      "tables",
      "SELECT TOP (1001) t.name,t.temporal_type,t.is_memory_optimized,t.durability,t.is_filetable,t.lock_escalation,t.history_retention_period,t.history_retention_period_unit,hs.name AS historySchema,ht.name AS historyTable FROM " +
        table +
        " LEFT JOIN sys.tables ht ON ht.object_id=t.history_table_id LEFT JOIN sys.schemas hs ON hs.schema_id=ht.schema_id" +
        where +
        " ORDER BY t.name",
    ],
    [
      "columns",
      "SELECT TOP (10001) t.name AS tableName,c.name,c.column_id,ty.name AS typeName,ts.name AS typeSchema,ty.is_user_defined,ty.is_assembly_type,c.max_length,c.precision,c.scale,c.is_nullable,c.is_identity,c.collation_name,c.is_computed,c.is_sparse,c.is_column_set,c.is_hidden,c.generated_always_type,c.is_rowguidcol,c.is_filestream,c.encryption_type,c.is_masked,dc.definition AS defaultDefinition,cc.definition AS computedDefinition,cc.is_persisted,CONVERT(nvarchar(128),ic.seed_value) AS identitySeed,CONVERT(nvarchar(128),ic.increment_value) AS identityIncrement,ic.is_not_for_replication AS identityNotForReplication FROM " +
        table +
        " JOIN sys.columns c ON c.object_id=t.object_id JOIN sys.types ty ON ty.user_type_id=c.user_type_id JOIN sys.schemas ts ON ts.schema_id=ty.schema_id LEFT JOIN sys.default_constraints dc ON dc.object_id=c.default_object_id LEFT JOIN sys.computed_columns cc ON cc.object_id=c.object_id AND cc.column_id=c.column_id LEFT JOIN sys.identity_columns ic ON ic.object_id=c.object_id AND ic.column_id=c.column_id" +
        where +
        " ORDER BY t.name,c.column_id",
    ],
    [
      "indexes",
      "SELECT TOP (10001) t.name AS tableName,i.name,i.type,i.is_unique,i.is_primary_key,i.is_unique_constraint,i.is_disabled,i.is_hypothetical,i.has_filter,i.filter_definition,i.fill_factor,i.is_padded,i.ignore_dup_key,i.allow_row_locks,i.allow_page_locks,ic.key_ordinal,ic.index_column_id,ic.is_descending_key,ic.is_included_column,c.name AS columnName FROM " +
        table +
        " JOIN sys.indexes i ON i.object_id=t.object_id LEFT JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id LEFT JOIN sys.columns c ON c.object_id=t.object_id AND c.column_id=ic.column_id" +
        where +
        " AND i.index_id>0 ORDER BY t.name,i.name,ic.index_column_id",
    ],
    [
      "constraints",
      "SELECT TOP (10001) t.name AS tableName,c.name,c.type,c.definition,c.is_disabled,c.is_not_trusted,c.is_not_for_replication,c.parent_column_id FROM " +
        table +
        " JOIN sys.check_constraints c ON c.parent_object_id=t.object_id" +
        where +
        " ORDER BY t.name,c.name",
    ],
    [
      "foreignKeys",
      "SELECT TOP (10001) t.name AS tableName,f.name,rs.name AS targetSchema,rt.name AS targetTable,pc.name AS columnName,rc.name AS targetColumn,fc.constraint_column_id,f.delete_referential_action,f.update_referential_action,f.is_disabled,f.is_not_trusted,f.is_not_for_replication,f.key_index_id FROM " +
        table +
        " JOIN sys.foreign_keys f ON f.parent_object_id=t.object_id JOIN sys.foreign_key_columns fc ON fc.constraint_object_id=f.object_id JOIN sys.tables rt ON rt.object_id=f.referenced_object_id JOIN sys.schemas rs ON rs.schema_id=rt.schema_id JOIN sys.columns pc ON pc.object_id=t.object_id AND pc.column_id=fc.parent_column_id JOIN sys.columns rc ON rc.object_id=rt.object_id AND rc.column_id=fc.referenced_column_id" +
        where +
        " ORDER BY t.name,f.name,fc.constraint_column_id",
    ],
  ];
  return (
    guard +
    "DECLARE @persistivo_json nvarchar(max)=(SELECT " +
    version +
    " AS version," +
    sections
      .map(
        ([name, sql]) =>
          "JSON_QUERY((" +
          sql +
          " FOR JSON PATH, INCLUDE_NULL_VALUES)) AS " +
          name,
      )
      .join(",") +
    " FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);\n" +
    "DECLARE @persistivo_bytes varbinary(max)=CONVERT(varbinary(max),@persistivo_json); DECLARE @persistivo_size int=DATALENGTH(@persistivo_bytes);\n" +
    "IF @persistivo_size IS NULL OR @persistivo_size<2 OR @persistivo_size>262144 THROW 50005,\x27METADATA_OUTPUT_LIMIT\x27,1;\n" +
    "DECLARE @persistivo_offset int=1; WHILE @persistivo_offset<=@persistivo_size BEGIN SELECT \x27PERSISTIVO_M9_HEX \x27+CONVERT(varchar(6000),SUBSTRING(@persistivo_bytes,@persistivo_offset,3000),2); SET @persistivo_offset=@persistivo_offset+3000; END;\n" +
    "SELECT \x27PERSISTIVO_M9_END \x27+CONVERT(varchar(12),@persistivo_size);\nGO\n"
  );
}
export function sqlServerMetadataArgs(p: M9Source, certificate: string) {
  if (p.engine !== "sqlserver" || !isIP(p.ip)) throw Error("M9_SOURCE_ENGINE");
  // -Ns + -J pins the exact server certificate; local expiry/IP identity
  // is verified before invoking sqlcmd. No -C or SQLCMD scripts are imported.
  return [
    "-S",
    "tcp:" + p.ip + "," + p.port,
    "-d",
    p.database,
    "-U",
    p.role,
    "-Ns",
    "-J",
    certificate,
    "-b",
    "-r1",
    "-l",
    "5",
    "-t",
    "25",
    "-h",
    "-1",
    "-w",
    "8192",
    "-W",
    "-x",
  ];
}
/** Environment variable that carries the MongoDB source password to mongosh.
 * The program file never contains the credential; the script removes the
 * variable from its own environment as soon as it is read. */
export const M9_MONGO_PASSWORD_ENV = "PERSISTIVO_M9_SOURCE_PASSWORD";
export function mongoMetadataProgram(p: M9Source, certificate: string) {
  if (p.engine !== "mongodb" || !isIP(p.ip)) throw Error("M9_SOURCE_ENGINE");
  const ip = isIP(p.ip) === 6 ? "[" + p.ip + "]" : p.ip;
  const uriPrefix = "mongodb://" + encodeURIComponent(p.role) + ":";
  const uriSuffix =
    "@" +
    ip +
    ":" +
    p.port +
    "/" +
    p.database +
    "?authSource=" +
    p.database +
    "&directConnection=true&tls=true&tlsCAFile=" +
    encodeURIComponent(certificate) +
    "&serverSelectionTimeoutMS=5000&connectTimeoutMS=5000&socketTimeoutMS=10000&retryReads=false&retryWrites=false";
  return mongoshFileProgram(
    [
      "await config.set('enableTelemetry',false);await config.set('disableLogging',true);await config.set('updateURL','');await config.set('disableSchemaSampling',true);",
      "const secret=process.env." +
        M9_MONGO_PASSWORD_ENV +
        ";delete process.env." +
        M9_MONGO_PASSWORD_ENV +
        ";if(typeof secret!=='string'||!secret)throw Error('METADATA_CREDENTIAL');",
      "const session=new Mongo(" +
        JSON.stringify(uriPrefix) +
        "+encodeURIComponent(secret)+" +
        JSON.stringify(uriSuffix) +
        ").getDB(" +
        JSON.stringify(p.database) +
        ");",
      "const checked=async cmd=>{const r=await session.runCommand(cmd);if(Number(r.ok)!==1)throw Error('METADATA_COMMAND');return r;};",
      "const auth=(await checked({connectionStatus:1,showPrivileges:true})).authInfo;",
      "const database=" +
        JSON.stringify(p.database) +
        ",role=" +
        JSON.stringify(p.role) +
        ",version=" +
        JSON.stringify(p.version) +
        ";",
      "if(!auth||auth.authenticatedUsers.length!==1||auth.authenticatedUsers[0].db!==database||auth.authenticatedUsers[0].user!==role)throw Error('METADATA_IDENTITY');",
      "const privileges=auth.authenticatedUserPrivileges;if(!Array.isArray(privileges)||!privileges.length||privileges.length>64)throw Error('METADATA_PRIVILEGE');",
      "const actions=new Set();for(const p of privileges){if(Object.keys(p.resource).length!==2||p.resource.db!==database||p.resource.collection!==''||!Array.isArray(p.actions)||p.actions.some(a=>!['listCollections','listIndexes'].includes(a)))throw Error('METADATA_PRIVILEGE');for(const a of p.actions)actions.add(a);}",
      "if(actions.size!==2)throw Error('METADATA_PRIVILEGE');",
      "const build=await checked({buildInfo:1});if(build.version!==version)throw Error('METADATA_VERSION');",
      "const readBatch=(r,limit)=>{if(!r.cursor||String(r.cursor.id)!=='0'||!Array.isArray(r.cursor.firstBatch)||r.cursor.firstBatch.length>limit)throw Error('METADATA_LIMIT');return r.cursor.firstBatch;};",
      "const collections=readBatch(await checked({listCollections:1,filter:{type:'collection'},cursor:{batchSize:101},nameOnly:false,authorizedCollections:false}),100);",
      "const rows=[];for(const item of collections){if(typeof item.name!=='string'||item.name.startsWith('system.')||item.name.length>255)throw Error('METADATA_SCOPE');const indexes=readBatch(await checked({listIndexes:item.name,cursor:{batchSize:65}}),64);rows.push({name:item.name,options:item.options??{},indexes});}",
      "print('PERSISTIVO_M9 '+EJSON.stringify({version,collections:rows},{relaxed:false}));",
    ].join("\n"),
  );
}
