import { parseMongoMetadata } from "./mongodb-metadata.js";
import { parseMongoDocumentAnalysis } from "./mongodb-document-policy.js";

/** Verify the two redacted projections describe the same declared catalog.
 * This is a consistency check, not authentication or execution authority. */
export function bindMongoDocumentCapture(
  catalogInput: unknown,
  documentInput: unknown,
) {
  const catalog = parseMongoMetadata(catalogInput);
  const document = parseMongoDocumentAnalysis(documentInput);
  if (
    catalog.version !== document.version ||
    catalog.scopeSha256 !== document.scopeSha256 ||
    catalog.collections.length !== document.collections.length ||
    catalog.coverage !== "partial"
  )
    throw Error("MONGO_CAPTURE_SCOPE");
  const collections = new Map(
    catalog.collections.map((c) => [c.identitySha256, c]),
  );
  for (const c of document.collections) {
    const source = collections.get(c.identitySha256);
    if (
      !source ||
      source.indexes.length !== c.indexes.length ||
      c.indexes.some(
        (i) =>
          !source.indexes.some(
            (j) =>
              j.identitySha256 === i.identitySha256 &&
              (i.definitionSha256 === undefined ||
                j.definitionSha256 === i.definitionSha256),
          ),
      ) ||
      (source.validatorSha256 === null) !== (c.validator === "absent") ||
      (c.validatorSha256 !== undefined &&
        source.validatorSha256 !== c.validatorSha256)
    )
      throw Error("MONGO_CAPTURE_SCOPE");
  }
  return { catalog, document };
}
