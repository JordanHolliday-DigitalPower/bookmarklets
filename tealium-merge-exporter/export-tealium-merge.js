// Run in the Tealium iQ DevTools console with the two-version merge wizard open.
// Extract the downloaded ZIP and open its folder in VS Code to review incoming changes.
(async () => {
  const ui = window.utui;
  const sides = [
    ["ancestor", ui?.ancestor_data],
    ["current", ui?.data],
    ["incoming", ui?.incoming_data],
  ];
  for (const [name, snapshot] of sides) {
    if (!snapshot || typeof snapshot !== "object" || !Object.keys(snapshot).length) {
      throw new Error("Missing " + name + " snapshot. Open the two-version merge wizard first.");
    }
  }
  if (!globalThis.crypto?.subtle || typeof CompressionStream === "undefined") {
    throw new Error("Run in a modern browser on the HTTPS Tealium page.");
  }

  // Capture all sides synchronously so later UI changes cannot affect the export.
  // Keep JavaScript-only values visible in JSON diffs using explicit type markers.
  const marker = "$tealiumExportType";
  const tagged = (type, fields = {}) => ({ [marker]: type, ...fields });
  const childPath = (path, key) => path + "/" + String(key).replace(/~/g, "~0").replace(/\//g, "~1");
  function normalize(value, path, parents) {
    if (value === null || typeof value === "boolean" || typeof value === "string") return value;
    switch (typeof value) {
      case "number":
        if (Object.is(value, -0)) return tagged("number", { value: "-0" });
        return Number.isFinite(value) ? value : tagged("number", { value: String(value) });
      case "undefined": return tagged("undefined");
      case "bigint": return tagged("bigint", { value: String(value) });
      case "symbol": return tagged("symbol", { description: value.description ?? null, globalKey: Symbol.keyFor(value) ?? null });
      case "function": return tagged("function", { source: Function.prototype.toString.call(value) });
    }
    if (parents.has(value)) return tagged("reference", { pointer: parents.get(value) });
    parents.set(value, path);
    let result;
    if (Array.isArray(value)) {
      result = Array.from({ length: value.length }, (_, i) => Object.hasOwn(value, i)
        ? normalize(value[i], childPath(path, i), parents) : tagged("array-hole"));
      const extra = Object.keys(value).filter(key => String(Number(key) >>> 0) !== key || Number(key) >= value.length);
      if (extra.length) {
        const properties = Object.create(null);
        for (const key of extra.sort()) properties[key] = normalize(value[key], childPath(path, key), parents);
        result = tagged("array", { items: result, properties });
      }
    } else if (Object.prototype.toString.call(value) === "[object Date]") {
      result = tagged("date", { value: Date.prototype.toJSON.call(value) });
    } else {
      if (Object.prototype.toString.call(value) !== "[object Object]") {
        throw new Error("Non-JSON object at " + path);
      }
      result = Object.create(null);
      for (const key of Object.keys(value).sort()) {
        result[key] = normalize(value[key], childPath(path, key), parents);
      }
      if (Object.hasOwn(result, marker)) result = tagged("object", { properties: result });
    }
    parents.delete(value);
    return result;
  }
  const snapshots = sides.map(([name, data]) => [name, normalize(data, "", new Map())]);
  const encoder = new TextEncoder();
  const bytes = text => encoder.encode(text);
  const hex = data => Array.from(data, b => b.toString(16).padStart(2, "0")).join("");
  function join(parts) {
    const output = new Uint8Array(parts.reduce((size, p) => size + p.length, 0));
    let offset = 0;
    for (const part of parts) {
      output.set(part, offset);
      offset += part.length;
    }
    return output;
  }
  const sha1 = async data => new Uint8Array(await crypto.subtle.digest("SHA-1", data));
  const objects = new Map();
  async function add(type, content) {
    const id = await sha1(join([bytes(type + " " + content.length + "\0"), content]));
    objects.set(hex(id), { type, content });
    return id;
  }
  async function tree(entries) {
    // Git sorts directories as though their names ended with a slash.
    for (const entry of entries) entry.sortKey = hex(bytes(entry.name + (entry.dir ? "/" : "")));
    entries.sort((a, b) => a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0);
    return add("tree", join(entries.flatMap(e => [
      bytes((e.dir ? "40000 " : "100644 ") + e.name + "\0"), e.id,
    ])));
  }
  const refs = new Map();
  const branches = new Map();
  function branchPart(value, fallback) {
    const clean = String(value ?? "").normalize("NFC")
      .replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-")
      .replace(/\.{2,}/g, "-").replace(/^[.-]+|[.-]+$/g, "");
    // Bound the encoded length so each ref component fits on disk.
    let part = "";
    for (const char of clean) {
      if (bytes(part + char).length > 72) break;
      part += char;
    }
    return part.replace(/[.-]+$/g, "") || fallback;
  }
  function branchName(role, snapshot) {
    const scalar = value => (typeof value === "string" || typeof value === "number") && String(value).trim();
    const version = scalar(snapshot.settings?.revision) || scalar(snapshot.revision);
    const revision = scalar(snapshot.settings?.minorrevision) || scalar(snapshot.minorrevision);
    const history = snapshot.publish_history?.[version];
    const title = [history?.[revision]?.title, snapshot.title, history?.title, history?.[version]?.title]
      .find(value => typeof value === "string" && value.trim());
    const ref = role + "--" + branchPart(title, "untitled") +
      "--v-" + branchPart(version || "", "unknown") + "--r-" + branchPart(revision || "", "unknown");
    return ref.replace(/\.lock$/i, "-lock");
  }
  const sections = [
    ["manage", "tags"],
    ["loadrules", "load-rules"],
    ["customizations", "extensions"],
    ["define", "variables"],
    ["configurations", "consent-configurations"],
    ["integrations", "consent-integrations"],
    ["exemptions", "consent-exemptions"],
  ];
  const profileKey = ui.data.settings.account + "_" + ui.data.settings.profileid;
  const stash = window.diffapi?.getStash(profileKey);
  if (!Array.isArray(stash?.current) || !Array.isArray(stash?.source)) {
    throw new Error("Open the two-version merge wizard and wait for its change lists before exporting.");
  }
  const operations = ui.constants.operation;
  const visible = new Map(sections.map(([key]) => [key, new Set()]));
  const incomingRules = new Map();
  for (const row of stash.source) {
    if (row.subject === "loadrules" && !incomingRules.has(row.id)) incomingRules.set(row.id, row);
  }
  for (const row of stash.source) {
    if (![operations.ADDED, operations.UPDATED, operations.REMOVED].includes(row.category)) continue;
    const side = row.category === operations.REMOVED ? "_source" : "_target";
    if (row.subject === "loadrules" && incomingRules.get(row.id)?.[side]?.obj?.createdByEvent) continue;
    visible.get(row.subject)?.add(String(row.id));
  }
  const ignored = {
    manage: new Set(["publishedTargets", "sort", "settings", "dsID", "publish_revisions"]),
    loadrules: new Set(["containerId", "sort", "settings", "editable", "_id", "publish_revisions"]),
    customizations: new Set(["publishedTargets", "sort", "settings", "publish_revisions", "extType"]),
    define: new Set(["sort", "settings", "imported", "publish_revisions"]),
  };
  function wizardFields(section, item) {
    if (Array.isArray(item)) return item.map(value => wizardFields(section, value));
    if (item === null || typeof item !== "object") return item;
    const result = Object.create(null);
    for (const [key, value] of Object.entries(item)) {
      if (ignored[section]?.has(key)) continue;
      if (section === "customizations" && key === "code" && item.id &&
          item.id === ui.constants.extension_ids.EVENT) continue;
      if (ignored[section] && key === "labels" && value === "") continue;
      if (section === "manage" && key === "map" && Object.keys(value ?? {}).length === 0) continue;
      result[key] = wizardFields(section, value);
    }
    return result;
  }
  // Keep the first known title per ID across all three refs. A rename then appears
  // as a title-field edit, even when the rest of the record changes substantially.
  const filenames = new Map(sections.map(([key]) => [key, new Map()]));
  async function objectFilename(section, id, item) {
    const cache = filenames.get(section);
    if (cache.has(id)) return cache.get(id);
    const title = [item?.title, item?.name, item?.tag_name].find(
      value => typeof value === "string" && value.trim()
    ) || "Untitled";
    const clean = value => Array.from(value.normalize("NFC")
      .replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "-").replace(/\s+/gu, " ").trim())
      .slice(0, 40).join("").replace(/[. ]+$/u, "");
    let prefix = id;
    if (!/^\d{1,40}$/.test(id)) {
      const shortId = Array.from(clean(id)).slice(0, 8).join("") || "id";
      prefix = "key-" + shortId + "-" + hex(await sha1(bytes(JSON.stringify(id))));
    }
    const filename = prefix + " - " + (clean(title) || "Untitled");
    cache.set(id, filename);
    return filename;
  }
  const identity = "Tealium Export <export@localhost> " + Math.floor(Date.now() / 1000) + " +0000";
  const inventories = new Map();
  const preview = new Map();
  const risks = [];
  for (const [name, snapshot] of snapshots) {
    inventories.set(name, new Map());
    branches.set(name, branchName(name, snapshot));
  }
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const record = value => value !== null && typeof value === "object" &&
    !Array.isArray(value) && !Object.hasOwn(value, marker);
  // Undefined represents an absent field. Actual JS undefined was tagged during capture.
  function mergeField(base, local, remote, path, issues) {
    if (equal(local, remote)) return local;
    if (equal(base, local)) return remote;
    if ([base, local, remote].every(record)) {
      const result = Object.create(null);
      const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
      for (const key of [...keys].sort()) {
        const merged = mergeField(base[key], local[key], remote[key], childPath(path, key), issues);
        if (merged !== undefined) result[key] = merged;
      }
      return result;
    }
    const describe = value => value === undefined ? { present: false } : { present: true, value };
    issues.push({
      field: path || "(whole item)",
      reason: equal(base, remote) ? "Accepting the incoming item can overwrite a current-only edit"
        : "Both sides changed this field differently",
      ancestor: describe(base), current: describe(local), incoming: describe(remote),
    });
    return local;
  }
  function writeItem(inventory, path, section, item) {
    if (item === undefined) return;
    if (section === "customizations" && typeof item?.code === "string") {
      const { code, ...metadata } = item;
      inventory.set(path + ".js", code);
      item = metadata;
    }
    inventory.set(path + ".json", JSON.stringify(item, null, 2) + "\n");
  }
  for (const [section, folder] of sections) {
    for (const id of visible.get(section)) {
      const items = snapshots.map(([, snapshot]) => {
        const data = (ignored[section] ? snapshot : snapshot.consentIntegrations)?.[section];
        return data && Object.hasOwn(data, id) ? wizardFields(section, data[id]) : undefined;
      });
      const [base, local, remote] = items;
      if (equal(base, remote) || equal(local, remote)) continue;
      const path = folder + "/" + await objectFilename(section, id, base ?? local ?? remote);
      for (const [i, [name]] of snapshots.entries()) writeItem(inventories.get(name), path, section, items[i]);
      const issues = [];
      const merged = mergeField(base, local, remote, "", issues);
      writeItem(preview, path, section, merged);
      if (issues.length) risks.push({ section, id, file: path, fields: issues });
    }
  }
  const current = inventories.get("current");
  const incoming = inventories.get("incoming");
  const changedPaths = [...new Set([...current.keys(), ...incoming.keys()])]
    .filter(path => current.get(path) !== incoming.get(path));
  const currentIndex = new Map();
  for (const [name, inventory] of inventories) {
    const folders = new Map();
    for (const path of changedPaths) {
      if (!inventory.has(path)) continue;
      const [folder, filename] = path.split("/");
      if (!folders.has(folder)) folders.set(folder, []);
      const id = await add("blob", bytes(inventory.get(path)));
      folders.get(folder).push({ name: filename, id });
      if (name === "current") currentIndex.set(path, id);
    }
    const root = [];
    for (const [folder, files] of folders) root.push({ name: folder, dir: true, id: await tree(files) });
    const parent = name === "ancestor" ? "" : "parent " + refs.get("ancestor") + "\n";
    const commit = "tree " + hex(await tree(root)) + "\n" + parent +
      "author " + identity + "\ncommitter " + identity + "\n\nTealium " + name + " snapshot\n";
    refs.set(name, hex(await add("commit", bytes(commit))));
  }

  // Git index v2 uses big-endian fields and NUL-padded entries in bytewise path order.
  async function makeIndex(entries) {
    const header = new Uint8Array(12);
    header.set(bytes("DIRC"));
    const view = new DataView(header.buffer);
    view.setUint32(4, 2);
    view.setUint32(8, entries.size);
    const parts = [header];
    const sorted = Array.from(entries, ([path, id]) => [hex(bytes(path)), bytes(path), id]);
    sorted.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    for (const [, path, id] of sorted) {
      const entry = new Uint8Array(Math.ceil((62 + path.length + 1) / 8) * 8);
      const fields = new DataView(entry.buffer);
      fields.setUint32(24, 0o100644);
      entry.set(id, 40);
      fields.setUint16(60, Math.min(path.length, 4095));
      entry.set(path, 62);
      parts.push(entry);
    }
    const body = join(parts);
    return join([body, await sha1(body)]);
  }

  // Store entries without ZIP compression. Git loose objects already use zlib.
  function makeZip(files) {
    const table = Uint32Array.from({ length: 256 }, (_, n) => {
      for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
      return n;
    });
    const chunks = [], directory = [];
    let offset = 0, directorySize = 0;
    for (const [path, content] of files) {
      const name = bytes(path);
      let crc = 0xffffffff;
      for (const byte of content) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
      const local = new Uint8Array(30);
      const record = new DataView(local.buffer);
      record.setUint32(0, 0x04034b50, true);
      record.setUint16(4, 20, true);
      record.setUint16(6, 0x0800, true); // UTF-8 filenames
      record.setUint16(12, 0x21, true); // 1980-01-01
      record.setUint32(14, ~crc, true);
      record.setUint32(18, content.length, true);
      record.setUint32(22, content.length, true);
      record.setUint16(26, name.length, true);
      chunks.push(local, name, content);
      const central = new Uint8Array(46);
      const fields = new DataView(central.buffer);
      fields.setUint32(0, 0x02014b50, true);
      fields.setUint16(4, 20, true);
      central.set(local.subarray(4, 30), 6);
      fields.setUint32(42, offset, true);
      directory.push(central, name);
      directorySize += central.length + name.length;
      offset += local.length + name.length + content.length;
    }
    if (files.size >= 65535 || offset + directorySize >= 0xffffffff) {
      throw new Error("Review archive exceeds standard ZIP size limits.");
    }
    const end = new Uint8Array(22);
    const fields = new DataView(end.buffer);
    fields.setUint32(0, 0x06054b50, true);
    fields.setUint16(8, files.size, true);
    fields.setUint16(10, files.size, true);
    fields.setUint32(12, directorySize, true);
    fields.setUint32(16, offset, true);
    return new Blob([...chunks, ...directory, end], { type: "application/zip" });
  }

  const files = new Map([
    [".git/HEAD", bytes("ref: refs/heads/" + branches.get("current") + "\n")],
    [".git/config", bytes("[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tfilemode = false\n\tautocrlf = false\n")],
    [".git/info/attributes", bytes("* -text\n")],
    [".git/info/exclude", bytes("!*\n")],
    [".git/index", await makeIndex(currentIndex)],
  ]);
  for (const [role, id] of refs) files.set(".git/refs/heads/" + branches.get(role), bytes(id + "\n"));
  for (const [id, { type, content }] of objects) {
    const stream = new Blob([bytes(type + " " + content.length + "\0"), content])
      .stream().pipeThrough(new CompressionStream("deflate"));
    files.set(".git/objects/" + id.slice(0, 2) + "/" + id.slice(2), new Uint8Array(await new Response(stream).arrayBuffer()));
  }
  for (const path of changedPaths) {
    if (preview.has(path)) files.set(path, bytes(preview.get(path)));
  }
  if (risks.length) files.set("MERGE-RISKS.json", bytes(JSON.stringify(risks, null, 2) + "\n"));
  const url = URL.createObjectURL(makeZip(files));
  const link = document.createElement("a");
  link.href = url;
  link.download = "tealium-ide-review.zip";
  link.click();
  console.table(Object.fromEntries(branches));
  setTimeout(() => URL.revokeObjectURL(url), 60000);
})().catch(error => console.error("Tealium export failed:", error));
