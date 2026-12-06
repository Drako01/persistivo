function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
export function zip(entries) {
  const local = [],
    central = [];
  let offset = 0;
  for (const [name, value] of entries) {
    const n = Buffer.from(name),
      v = Buffer.from(value),
      h = Buffer.alloc(30),
      c = Buffer.alloc(46),
      crc = crc32(v);
    h.writeUInt32LE(0x04034b50);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(v.length, 18);
    h.writeUInt32LE(v.length, 22);
    h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(v.length, 20);
    c.writeUInt32LE(v.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    local.push(h, n, v);
    central.push(c, n);
    offset += h.length + n.length + v.length;
  }
  const directory = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
export const files = [
  "[Content_Types].xml",
  "extension.vsixmanifest",
  "extension/package.json",
  "extension/extension.cjs",
  "extension/LICENSE",
  "extension/README.md",
  "extension/package.nls.json",
  "extension/package.nls.es.json",
  "extension/package.nls.pt-br.json",
  "extension/branding/assets/persistivo-icon-256.png",
  "extension/branding/assets/persistivo-activity-bar.svg",
  "extension/dist/packages/extension/src/host.js",
  "extension/dist/mcp.mjs",
  "extension/dist/mcp-tools.json",
  "extension/dist/mcp-licenses.txt",
];
export const manifest = {
  name: "persistivo",
  publisher: "armotusitio",
  version: "0.1.0-dev",
  main: "./extension.cjs",
  license: "MIT",
};
export const fixture = () =>
  files.map((n) => [
    n,
    n.endsWith("/package.json") ? JSON.stringify(manifest) : "synthetic",
  ]);
