-- Persistivo capture v1. Explicitly reviewed manual use only; no migration or business-row SQL.
-- psql -X -qAt -v ON_ERROR_STOP=1 -v scope=public -f tools/postgres/catalog-capture.sql
-- Use a separately authorized read-only role on an isolated synthetic database.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '10s';
SET LOCAL lock_timeout = '2s';
WITH
requested AS (
  SELECT :'scope'::text AS name
  WHERE :'scope'::text ~ '^[a-zA-Z_][a-zA-Z0-9_]{0,62}
rels AS MATERIALIZED (
  SELECT c.oid,c.relname,n.nspname,c.relkind
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  JOIN requested s ON s.name=n.nspname
  WHERE c.relkind IN ('r','p','v','m','f','S')
  ORDER BY c.oid LIMIT 10001
),
tables AS MATERIALIZED (SELECT * FROM rels WHERE relkind IN ('r','p')),
cols AS MATERIALIZED (
  SELECT a.attrelid,a.attnum,a.attname,
    pg_catalog.format_type(a.atttypid,a.atttypmod) AS type,
    NOT a.attnotnull AS nullable,a.atthasdef,a.attidentity,a.attgenerated,
    cn.nspname AS collation_namespace,co.collname AS collation_name
  FROM pg_catalog.pg_attribute a JOIN tables t ON t.oid=a.attrelid
  LEFT JOIN pg_catalog.pg_collation co ON co.oid=a.attcollation
  LEFT JOIN pg_catalog.pg_namespace cn ON cn.oid=co.collnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped
  ORDER BY a.attrelid,a.attnum LIMIT 10001
),
cons AS MATERIALIZED (
  SELECT c.oid,c.conrelid,c.conname,c.contype,c.conkey,c.convalidated,
    c.confrelid,c.confkey,c.confdeltype,c.confupdtype,c.confmatchtype
  FROM pg_catalog.pg_constraint c JOIN tables t ON t.oid=c.conrelid
  ORDER BY c.oid LIMIT 10001
),
idx AS MATERIALIZED (
  SELECT i.indrelid,i.indexrelid,ic.relname,am.amname,i.indisunique,i.indisvalid,
    i.indkey,i.indoption,
    (i.indpred IS NULL AND i.indexprs IS NULL AND i.indnatts=i.indnkeyatts
      AND am.amname IN ('btree','hash','gist','spgist','gin','brin')
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.unnest(i.indkey) AS k(n) WHERE k.n<=0)
      AND (SELECT count(DISTINCT k.n) FROM pg_catalog.unnest(i.indkey) AS k(n))=i.indnkeyatts) AS supported
  FROM pg_catalog.pg_index i JOIN tables t ON t.oid=i.indrelid
  JOIN pg_catalog.pg_class ic ON ic.oid=i.indexrelid
  JOIN pg_catalog.pg_am am ON am.oid=ic.relam
  ORDER BY i.indexrelid LIMIT 10001
),
budget AS (
 SELECT (SELECT count(*) FROM rels)+(SELECT count(*) FROM cols)+(SELECT count(*) FROM cons)+(SELECT count(*) FROM idx) AS n
),
payload AS (
 SELECT CASE WHEN (SELECT n FROM budget)>10000 THEN '[]'::jsonb ELSE
 COALESCE((SELECT pg_catalog.jsonb_agg(
   pg_catalog.jsonb_build_object('namespace',t.nspname,'name',t.relname,
   'columns',COALESCE((SELECT pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object('name',a.attname,'ordinal',a.attnum,'type',a.type,'nullable',a.nullable,'defaultPresent',a.atthasdef,
       'identity',CASE a.attidentity WHEN 'a' THEN 'always' WHEN 'd' THEN 'by-default' ELSE 'none' END,
       'generated',a.attgenerated<>'') ||
       CASE WHEN a.collation_name IS NOT NULL THEN pg_catalog.jsonb_build_object('collation',pg_catalog.jsonb_build_object('namespace',a.collation_namespace,'name',a.collation_name)) ELSE '{}'::jsonb END
     ORDER BY a.attnum) FROM cols a WHERE a.attrelid=t.oid),'[]'::jsonb),
   'constraints',COALESCE((SELECT pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object('name',c.conname,'kind',CASE c.contype WHEN 'p' THEN 'primary' WHEN 'u' THEN 'unique' WHEN 'f' THEN 'foreign' ELSE 'check' END,
       'validated',c.convalidated,'columns',COALESCE((SELECT pg_catalog.jsonb_agg(a.attname ORDER BY k.ord)
         FROM pg_catalog.unnest(c.conkey) WITH ORDINALITY k(n,ord)
         JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.n AND NOT a.attisdropped),'[]'::jsonb)) ||
       CASE WHEN c.contype='f' THEN pg_catalog.jsonb_build_object('references',(SELECT
          pg_catalog.jsonb_build_object('namespace',rn.nspname,'table',rc.relname,'columns',
            (SELECT pg_catalog.jsonb_agg(a.attname ORDER BY k.ord) FROM pg_catalog.unnest(c.confkey) WITH ORDINALITY k(n,ord)
             JOIN pg_catalog.pg_attribute a ON a.attrelid=c.confrelid AND a.attnum=k.n AND NOT a.attisdropped),
            'onDelete',CASE c.confdeltype WHEN 'a' THEN 'no-action' WHEN 'r' THEN 'restrict' WHEN 'c' THEN 'cascade' WHEN 'n' THEN 'set-null' WHEN 'd' THEN 'set-default' END,
            'onUpdate',CASE c.confupdtype WHEN 'a' THEN 'no-action' WHEN 'r' THEN 'restrict' WHEN 'c' THEN 'cascade' WHEN 'n' THEN 'set-null' WHEN 'd' THEN 'set-default' END,
            'match',CASE c.confmatchtype WHEN 's' THEN 'simple' WHEN 'f' THEN 'full' END)
          FROM pg_catalog.pg_class rc JOIN pg_catalog.pg_namespace rn ON rn.oid=rc.relnamespace WHERE rc.oid=c.confrelid))
       ELSE '{}'::jsonb END ORDER BY c.conname)
     FROM cons c WHERE c.conrelid=t.oid AND c.contype IN ('p','u','f','c') AND (c.contype<>'f' OR c.confmatchtype IN ('s','f'))),'[]'::jsonb),
   'indexes',COALESCE((SELECT pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object('name',i.relname,'unique',i.indisunique,'valid',i.indisvalid,'method',i.amname,'columns',
       (SELECT pg_catalog.jsonb_agg(a.attname ORDER BY k.ord) FROM pg_catalog.unnest(i.indkey) WITH ORDINALITY k(n,ord)
        JOIN pg_catalog.pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.n AND NOT a.attisdropped)) ||
     CASE WHEN i.amname='btree' THEN pg_catalog.jsonb_build_object('order',
       (SELECT pg_catalog.jsonb_agg(CASE WHEN (k.opt::integer & 1)=1 THEN 'desc' ELSE 'asc' END ORDER BY k.ord)
        FROM pg_catalog.unnest(i.indoption) WITH ORDINALITY k(opt,ord))) ELSE '{}'::jsonb END
     ORDER BY i.relname) FROM idx i WHERE i.indrelid=t.oid AND i.supported),'[]'::jsonb)
   ) ORDER BY t.nspname,t.relname) FROM tables t),'[]'::jsonb) END AS tables
)
SELECT pg_catalog.jsonb_build_object(
 'schemaVersion',1,'kind','postgresql-catalog-capture',
 'serverVersionNum',pg_catalog.current_setting('server_version_num')::integer,
 'transactionReadOnly',pg_catalog.current_setting('transaction_read_only')='on',
 'scope',(SELECT name FROM requested),
 'truncated',(SELECT n FROM budget)>10000 OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_namespace n JOIN requested s ON s.name=n.nspname),
 'omitted',pg_catalog.jsonb_build_object(
   'otherRelations',(SELECT count(*) FROM rels WHERE relkind NOT IN ('r','p')),
   'unsupportedConstraints',(SELECT count(*) FROM cons WHERE NOT (contype IN ('p','u','f','c') AND (contype<>'f' OR confmatchtype IN ('s','f')))),
   'unsupportedIndexes',(SELECT count(*) FROM idx WHERE NOT supported)),
 'tables',(SELECT tables FROM payload));
ROLLBACK;

    AND lower(:'scope'::text) NOT LIKE 'pg\_%' ESCAPE '\'
    AND lower(:'scope'::text) <> 'information_schema'
),
rels AS MATERIALIZED (
  SELECT c.oid,c.relname,n.nspname,c.relkind
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  JOIN requested s ON s.name=n.nspname
  WHERE c.relkind IN ('r','p','v','m','f','S')
  ORDER BY c.oid LIMIT 10001
),
tables AS MATERIALIZED (SELECT * FROM rels WHERE relkind IN ('r','p')),
cols AS MATERIALIZED (
  SELECT a.attrelid,a.attnum,a.attname,
    pg_catalog.format_type(a.atttypid,a.atttypmod) AS type,
    NOT a.attnotnull AS nullable,a.atthasdef,a.attidentity,a.attgenerated,
    cn.nspname AS collation_namespace,co.collname AS collation_name
  FROM pg_catalog.pg_attribute a JOIN tables t ON t.oid=a.attrelid
  LEFT JOIN pg_catalog.pg_collation co ON co.oid=a.attcollation
  LEFT JOIN pg_catalog.pg_namespace cn ON cn.oid=co.collnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped
  ORDER BY a.attrelid,a.attnum LIMIT 10001
),
cons AS MATERIALIZED (
  SELECT c.oid,c.conrelid,c.conname,c.contype,c.conkey,c.convalidated,
    c.confrelid,c.confkey,c.confdeltype,c.confupdtype,c.confmatchtype
  FROM pg_catalog.pg_constraint c JOIN tables t ON t.oid=c.conrelid
  ORDER BY c.oid LIMIT 10001
),
idx AS MATERIALIZED (
  SELECT i.indrelid,i.indexrelid,ic.relname,am.amname,i.indisunique,i.indisvalid,
    i.indkey,i.indoption,
    (i.indpred IS NULL AND i.indexprs IS NULL AND i.indnatts=i.indnkeyatts
      AND am.amname IN ('btree','hash','gist','spgist','gin','brin')
      AND NOT EXISTS (SELECT 1 FROM pg_catalog.unnest(i.indkey) AS k(n) WHERE k.n<=0)
      AND (SELECT count(DISTINCT k.n) FROM pg_catalog.unnest(i.indkey) AS k(n))=i.indnkeyatts) AS supported
  FROM pg_catalog.pg_index i JOIN tables t ON t.oid=i.indrelid
  JOIN pg_catalog.pg_class ic ON ic.oid=i.indexrelid
  JOIN pg_catalog.pg_am am ON am.oid=ic.relam
  ORDER BY i.indexrelid LIMIT 10001
),
budget AS (
 SELECT (SELECT count(*) FROM rels)+(SELECT count(*) FROM cols)+(SELECT count(*) FROM cons)+(SELECT count(*) FROM idx) AS n
),
payload AS (
 SELECT CASE WHEN (SELECT n FROM budget)>10000 THEN '[]'::jsonb ELSE
 COALESCE((SELECT pg_catalog.jsonb_agg(
   pg_catalog.jsonb_build_object('namespace',t.nspname,'name',t.relname,
   'columns',COALESCE((SELECT pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object('name',a.attname,'ordinal',a.attnum,'type',a.type,'nullable',a.nullable,'defaultPresent',a.atthasdef,
       'identity',CASE a.attidentity WHEN 'a' THEN 'always' WHEN 'd' THEN 'by-default' ELSE 'none' END,
       'generated',a.attgenerated<>'') ||
       CASE WHEN a.collation_name IS NOT NULL THEN pg_catalog.jsonb_build_object('collation',pg_catalog.jsonb_build_object('namespace',a.collation_namespace,'name',a.collation_name)) ELSE '{}'::jsonb END
     ORDER BY a.attnum) FROM cols a WHERE a.attrelid=t.oid),'[]'::jsonb),
   'constraints',COALESCE((SELECT pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object('name',c.conname,'kind',CASE c.contype WHEN 'p' THEN 'primary' WHEN 'u' THEN 'unique' WHEN 'f' THEN 'foreign' ELSE 'check' END,
       'validated',c.convalidated,'columns',COALESCE((SELECT pg_catalog.jsonb_agg(a.attname ORDER BY k.ord)
         FROM pg_catalog.unnest(c.conkey) WITH ORDINALITY k(n,ord)
         JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.n AND NOT a.attisdropped),'[]'::jsonb)) ||
       CASE WHEN c.contype='f' THEN pg_catalog.jsonb_build_object('references',(SELECT
          pg_catalog.jsonb_build_object('namespace',rn.nspname,'table',rc.relname,'columns',
            (SELECT pg_catalog.jsonb_agg(a.attname ORDER BY k.ord) FROM pg_catalog.unnest(c.confkey) WITH ORDINALITY k(n,ord)
             JOIN pg_catalog.pg_attribute a ON a.attrelid=c.confrelid AND a.attnum=k.n AND NOT a.attisdropped),
            'onDelete',CASE c.confdeltype WHEN 'a' THEN 'no-action' WHEN 'r' THEN 'restrict' WHEN 'c' THEN 'cascade' WHEN 'n' THEN 'set-null' WHEN 'd' THEN 'set-default' END,
            'onUpdate',CASE c.confupdtype WHEN 'a' THEN 'no-action' WHEN 'r' THEN 'restrict' WHEN 'c' THEN 'cascade' WHEN 'n' THEN 'set-null' WHEN 'd' THEN 'set-default' END,
            'match',CASE c.confmatchtype WHEN 's' THEN 'simple' WHEN 'f' THEN 'full' END)
          FROM pg_catalog.pg_class rc JOIN pg_catalog.pg_namespace rn ON rn.oid=rc.relnamespace WHERE rc.oid=c.confrelid))
       ELSE '{}'::jsonb END ORDER BY c.conname)
     FROM cons c WHERE c.conrelid=t.oid AND c.contype IN ('p','u','f','c') AND (c.contype<>'f' OR c.confmatchtype IN ('s','f'))),'[]'::jsonb),
   'indexes',COALESCE((SELECT pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object('name',i.relname,'unique',i.indisunique,'valid',i.indisvalid,'method',i.amname,'columns',
       (SELECT pg_catalog.jsonb_agg(a.attname ORDER BY k.ord) FROM pg_catalog.unnest(i.indkey) WITH ORDINALITY k(n,ord)
        JOIN pg_catalog.pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.n AND NOT a.attisdropped)) ||
     CASE WHEN i.amname='btree' THEN pg_catalog.jsonb_build_object('order',
       (SELECT pg_catalog.jsonb_agg(CASE WHEN (k.opt::integer & 1)=1 THEN 'desc' ELSE 'asc' END ORDER BY k.ord)
        FROM pg_catalog.unnest(i.indoption) WITH ORDINALITY k(opt,ord))) ELSE '{}'::jsonb END
     ORDER BY i.relname) FROM idx i WHERE i.indrelid=t.oid AND i.supported),'[]'::jsonb)
   ) ORDER BY t.nspname,t.relname) FROM tables t),'[]'::jsonb) END AS tables
)
SELECT pg_catalog.jsonb_build_object(
 'schemaVersion',1,'kind','postgresql-catalog-capture',
 'serverVersionNum',pg_catalog.current_setting('server_version_num')::integer,
 'transactionReadOnly',pg_catalog.current_setting('transaction_read_only')='on',
 'scope',(SELECT name FROM requested),
 'truncated',(SELECT n FROM budget)>10000 OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_namespace n JOIN requested s ON s.name=n.nspname),
 'omitted',pg_catalog.jsonb_build_object(
   'otherRelations',(SELECT count(*) FROM rels WHERE relkind NOT IN ('r','p')),
   'unsupportedConstraints',(SELECT count(*) FROM cons WHERE NOT (contype IN ('p','u','f','c') AND (contype<>'f' OR confmatchtype IN ('s','f')))),
   'unsupportedIndexes',(SELECT count(*) FROM idx WHERE NOT supported)),
 'tables',(SELECT tables FROM payload));
ROLLBACK;
