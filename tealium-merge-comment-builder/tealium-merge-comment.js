(() => {
  const ui = window.utui;
  const cache = ui?.util?.getProfileCachedHistory?.() || {};
  const published = ui?.data?.publish_history || {};
  const stamp = key => /^\d{12}$/.test(key);
  const pattern = /^V\s*(\d+(?:\.\d+)+)\b/i;
  const compare = (a, b) => {
    const x = a.split(".").map(Number), y = b.split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    }
    return 0;
  };
  const records = id => [cache[id], published[id]].filter(Boolean)
    .flatMap(entry => Object.keys(entry).filter(stamp).map(key => [key, entry[key]]))
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, record]) => record);

  // Expected naming: "V 3.1.146 DEV (Product normalization fix)". Anything else is used as is.
  function parse(title) {
    const match = title.trim().match(/^V\s*(\d+(?:\.\d+)+)(?:\s+([^\s()]+))?\s*\((.*)\)$/i);
    const description = match?.[3].trim();
    if (!description) return null;
    let depth = 0;
    for (const char of description) {
      depth += char === "(" ? 1 : char === ")" ? -1 : 0;
      if (depth < 0) return null;
    }
    return depth ? null : { number: match[1], environment: match[2] || "", description };
  }

  const ids = [...new Set([...Object.keys(cache), ...Object.keys(published)])].filter(stamp);
  const versions = ids.map(id => {
    const list = records(id);
    const named = [...list.map(r => r?.title), published[id]?.title]
      .filter(t => typeof t === "string" && t.trim());
    const title = (named.pop() || id).trim();
    const parts = parse(title);
    return {
      id, title,
      number: parts?.number || title.match(pattern)?.[1] || "",
      base: parts ? ["V " + parts.number, parts.environment].filter(Boolean).join(" ") : title,
      merged: parts ? "V " + parts.number + " (" + parts.description + ")" : title,
    };
  }).sort((a, b) => (!a.number - !b.number) || (a.number && b.number && compare(b.number, a.number))
    || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0));
  if (!versions.length) return alert("Open a Tealium iQ profile with cached version history.");
  const byId = new Map(versions.map(v => [v.id, v]));

  // Stay in the series (e.g. 3.1.x) of the most recently created version, so a stray
  // or old-scheme number elsewhere in the history cannot take over.
  const series = number => number.replace(/\.?\d+$/, "");
  const latest = versions.filter(v => v.number).reduce((a, b) => !a || b.id > a.id ? b : a, null);
  const highest = latest && versions.find(v => v.number && series(v.number) === series(latest.number));
  const next = highest ? "V " + highest.number.replace(/\d+$/, n => String(Number(n) + 1)) : "";

  const pick = value => ["name", "title", "label", "id"].map(k => value?.[k]).find(v => typeof v === "string" && v.trim());
  function customNames(value) {
    if (typeof value === "string") return value.split(",");
    if (Array.isArray(value)) return value.flatMap(customNames);
    if (!value || typeof value !== "object") return [];
    if (pick(value)) return [pick(value)];
    return Object.entries(value).map(([key, item]) => typeof item === "string" ? item : pick(item) || key);
  }
  const builtIn = [["dev", "Dev"], ["qa", "QA"], ["prod", "Prod"]];
  const custom = [...new Set(customNames(window._store?.settings?.settings?.customTargets)
    .map(s => String(s).trim()).filter(s => s && !builtIn.some(([key]) => key === s.toLowerCase())))];
  const environments = [...builtIn.map(([, name]) => name), ...custom];

  const baseDefault = byId.get(String(ui?.data?.settings?.revision || ""))
    || byId.get(String(ui?.ancestor_data?.revision || "")) || versions[0];
  const incoming = byId.get(String(ui?.incoming_data?.settings?.revision || ""));

  function el(tag, text) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  }
  function versionPicker(label, blank) {
    const select = el("select");
    select.setAttribute("aria-label", label);
    if (blank) select.add(new Option("Choose a version", ""));
    for (const v of versions) {
      select.add(new Option(v.title + " · " + v.id, v.id));
    }
    return select;
  }
  function listText(names) {
    if (names.length < 3) return names.join(" & ");
    return names.slice(0, -1).join(", ") + ", & " + names[names.length - 1];
  }
  async function copyText(text, fallback) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      fallback.select();
      if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
    }
  }

  const dialog = el("dialog");
  dialog.dataset.tiqMergeComment = "";
  dialog.setAttribute("aria-label", "Tealium merge comment");
  dialog.style.cssText = "width:min(720px,92vw);max-height:88vh;overflow:auto;padding:0;border:1px solid #aeb8c2;border-radius:10px;background:white;color:#18212b";
  const host = el("div");
  dialog.append(host);
  const root = host.attachShadow({mode: "open"});
  const style = el("style");
  style.textContent = [
    ":host{display:block;font:14px/1.45 system-ui;color:#18212b}main{padding:18px 22px}h2,h3,p{margin:6px 0}",
    "h3{margin-top:14px;font-size:14px}button,input,textarea,select{font:inherit}select{max-width:100%;flex:1}",
    "button{cursor:pointer;padding:4px 10px}.bar,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0}",
    "[hidden]{display:none!important}textarea{width:100%;box-sizing:border-box;resize:vertical;padding:6px;font-family:ui-monospace,monospace}",
    "label.env{margin-right:14px;white-space:nowrap}code{font-size:15px;font-weight:600}.note{color:#6a4b00;font-size:12px}",
    "footer{position:sticky;bottom:0;background:white;padding:8px 0}.copy{background:#16589b;color:white;border:0;border-radius:4px}"
  ].join("\n");
  const main = el("main");
  root.append(style, main);
  const close = el("button", "Close");
  close.onclick = () => dialog.close();
  const head = el("div");
  head.className = "bar";
  const title = el("h2", "Tealium merge comment");
  title.style.flex = "1";
  head.append(title, close);
  main.append(head);

  const nextBar = el("div");
  nextBar.className = "bar";
  const nextCopy = el("button", "Copy");
  const nextStatus = el("span");
  nextStatus.setAttribute("role", "status");
  const nextField = el("input");
  nextField.value = next;
  nextField.readOnly = true;
  nextField.hidden = true;
  nextCopy.disabled = !next;
  nextCopy.onclick = () => copyText(next, nextField)
    .then(() => { nextStatus.textContent = "Copied."; })
    .catch(() => { nextStatus.textContent = "Clipboard access failed."; });
  const source = el("small", highest ? "after " + highest.title + " · " + highest.id : "");
  nextBar.append("Next available version: ", el("code", next || "unknown"), nextCopy, source, nextField, nextStatus);
  main.append(nextBar);

  main.append(el("h3", "Based on"));
  const base = versionPicker("Based on version");
  base.value = baseDefault.id;
  const baseBar = el("div");
  baseBar.className = "bar";
  baseBar.append(base);
  main.append(baseBar);

  main.append(el("h3", "Merged versions"));
  const rows = el("div");
  const addRow = el("button", "Add version");
  main.append(rows, addRow);
  function add(id) {
    const row = el("div");
    row.className = "bar";
    const select = versionPicker("Merged version", true);
    select.value = id || "";
    select.onchange = refresh;
    const remove = el("button", "Remove");
    remove.onclick = () => { row.remove(); refresh(); };
    row.append(select, remove);
    rows.append(row);
    return select;
  }
  addRow.onclick = () => { add().focus(); refresh(); };

  main.append(el("h3", "Published to"));
  const envBar = el("div");
  const envChecks = environments.map(name => {
    const label = el("label");
    label.className = "env";
    const check = el("input");
    check.type = "checkbox";
    check.onchange = refresh;
    label.append(check, " " + name);
    envBar.append(label);
    return [name, check];
  });
  main.append(envBar);

  main.append(el("h3", "Comment"));
  const comment = el("textarea");
  comment.setAttribute("aria-label", "Comment");
  const note = el("p", "Edited by hand. Selection changes are not applied until you click Regenerate.");
  note.className = "note";
  const footer = el("footer");
  const copy = el("button", "Copy comment");
  copy.className = "copy";
  const regenerate = el("button", "Regenerate");
  const status = el("span");
  status.setAttribute("role", "status");
  footer.append(copy, regenerate, status);
  main.append(comment, note, footer);

  let edited = false;
  function generate() {
    const from = byId.get(base.value);
    const lines = ["Based on " + (from?.base || "")];
    for (const select of rows.querySelectorAll("select")) {
      const v = byId.get(select.value);
      if (v) lines.push("+ Merged " + v.merged);
    }
    const envs = envChecks.filter(([, check]) => check.checked).map(([name]) => name);
    if (envs.length) lines.push("Published to " + listText(envs));
    return lines.join("\n");
  }
  function refresh() {
    if (!edited) comment.value = generate();
    comment.rows = Math.max(4, comment.value.split("\n").length + 1);
    note.hidden = regenerate.hidden = !edited;
    status.textContent = "";
  }
  base.onchange = refresh;
  comment.oninput = () => { edited = true; note.hidden = regenerate.hidden = false; status.textContent = ""; };
  regenerate.onclick = () => { edited = false; refresh(); };
  copy.onclick = () => copyText(comment.value, comment)
    .then(() => { status.textContent = "Copied."; })
    .catch(() => { status.textContent = "Clipboard access failed. Select the text and copy it manually."; });

  add(incoming && incoming !== baseDefault ? incoming.id : "");
  refresh();
  dialog.onclose = () => dialog.remove();
  document.querySelector("dialog[data-tiq-merge-comment]")?.remove();
  document.body.append(dialog);
  dialog.showModal();
})();
