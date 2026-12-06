(() => {
  const ui = window.utui;
  const cache = ui?.util?.getProfileCachedHistory?.();
  const stamp = key => /^\d{12}$/.test(key);
  const versions = Object.keys(cache || {}).filter(stamp).sort().reverse().map(id => {
    const revisions = Object.keys(cache[id]).filter(stamp).sort()
      .map(key => [key, cache[id][key]]);
    const title = revisions.map(([, r]) => r.title).filter(Boolean).pop() || id;
    return { id, revisions, title };
  });
  if (!versions.length) return alert("Open a Tealium iQ profile with cached version history.");
  const ancestor = String(ui.ancestor_data?.revision || "");
  const owners = versions.filter(v => v.revisions.some(([key]) => key === ancestor));
  const loaded = versions.find(v => v.id === ancestor) || (owners.length === 1 && owners[0]);
  const headings = ["RELEASE DATE", "CHANGE DATE", "Consultant", "REQUESTED BY", "STATUS", "CHANGE",
    "TAG", "TICKET/PROJECT", "AFFECTED PAGES/LOCATIONS", "COMMENTS", "UUIDS CHANGED", "VERSION"];
  const drafts = new Map();

  function readDraft(version) {
    const items = new Map();
    const settings = version === loaded ? ui.data : null;
    let comment = "";
    for (const [revision, record] of version.revisions) {
      if (record.notes?.trim()) comment = record.notes;
      const events = Array.isArray(record.history) ? record.history : JSON.parse(record.history || "[]");
      for (const {action, data = {}} of events) {
        const kind = String(data.kind || action.split("_").slice(1).join(" ") || "Other");
        const type = kind.toLowerCase().replace(/[\s_-]/g, "");
        const uid = String(data.id ?? "");
        const library = String(data.library || "");
        const config = type === "tag" ? settings?.manage?.[uid] : settings?.customizations?.[uid];
        const sameSource = config && String(config.library || "") === library;
        const liveTitle = type === "tag" && sameSource && !action.startsWith("removed_")
          && data.operation !== "removed" && config.title;
        const name = liveTitle || data.title || data.name || data.tag_name || "";
        const key = uid || name ? JSON.stringify([type, library, uid || name]) : Symbol();
        const item = items.get(key) || { checked: true, kind, type, uid, library, added: false, actions: new Set() };
        item.name = name || item.name || "";
        item.added ||= action.startsWith("added_") || data.operation === "added";
        item.actions.add(action);
        item.revision = revision;
        item.operator = record.operator || "";
        item.rawScope = data.scope ?? item.rawScope ?? (sameSource ? config.scope : undefined);
        items.set(key, item);
      }
    }
    const list = [...items.values()];
    const knownTags = new Set([...Object.keys(settings?.manage || {}),
      ...list.filter(i => i.type === "tag" && i.uid).map(i => i.uid)]);
    const globals = new Set(["alltags","preloader","domready","beforeloadrules","afterloadrules","utagsync","aftertags"]);
    for (const i of list) {
      const parts = [i.rawScope].flat().filter(v => ["string", "number"].includes(typeof v))
        .flatMap(v => String(v).split(",")).map(s => s.trim()).filter(Boolean);
      i.scope = "";
      if (parts.length && parts.every(s => knownTags.has(s))) i.scope = parts.join(", ");
      else if (parts.length && parts.every(s => globals.has(s.toLowerCase().replace(/[\s_-]/g, "")))) i.scope = "none";
    }
    const number = version.title.match(/\bV\s*(\d+(?:\.\d+)+)\b/i)?.[1];
    return { items: list, edits: new Map(), comment, label: number ? "V " + number : version.title };
  }

  function el(tag, text) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  }
  const dialog = el("dialog");
  dialog.dataset.tiqReleaseReview = "";
  dialog.setAttribute("aria-label", "Tealium release notes");
  dialog.style.cssText = "width:min(900px,92vw);max-height:88vh;overflow:auto;padding:0;border:1px solid #aeb8c2;border-radius:10px;background:white;color:#18212b";
  const host = el("div");
  dialog.append(host);
  const root = host.attachShadow({mode:"open"});
  const style = el("style");
  style.textContent = [
    ":host{display:block;font:14px/1.45 system-ui;color:#18212b}main{padding:18px 22px}h2,h3,p{margin:6px 0}",
    "button,input,textarea,select{font:inherit}select{max-width:100%}button{cursor:pointer;padding:4px 10px}",
    ".bar,footer{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}",
    ".item{border-top:1px solid #ddd;padding:5px 0}.scope{display:block;margin-left:24px}",
    "[hidden]{display:none!important}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:4px;border-top:1px solid #ddd}",
    "th{width:150px;font-size:12px}textarea{width:100%;box-sizing:border-box;resize:vertical;padding:4px}",
    "footer{position:sticky;bottom:0;background:white;padding:8px 0}.copy{background:#16589b;color:white;border:0;border-radius:4px}"
  ].join("\n");
  const main = el("main");
  root.append(style, main);
  const picker = el("select");
  picker.setAttribute("aria-label", "Recent versions");
  for (const v of versions) picker.add(new Option(v.title + " · " + v.id, v.id));
  const change = el("button", "Change revision");
  const close = el("button", "Close");
  close.onclick = () => dialog.close();
  const bar = el("div");
  bar.className = "bar";
  bar.append(picker, change, close);
  const body = el("section");
  main.append(el("h2", "Tealium release notes"), bar, body);
  let current;

  function show(version) {
    let draft = drafts.get(version.id);
    if (!draft) {
      draft = readDraft(version);
      drafts.set(version.id, draft);
    }
    current = version;
    picker.value = current.id;
    change.disabled = true;
    body.replaceChildren(el("p", "Reviewing " + draft.label + " · " + current.id));
    const controls = el("div");
    controls.className = "bar";
    const count = el("span");
    const checks = new Map();
    for (const [label, value] of [["Select all", true], ["Clear all", false]]) {
      const button = el("button", label);
      button.onclick = () => {
        for (const [item, check] of checks) item.checked = check.checked = value;
        refresh();
      };
      controls.append(button);
    }
    controls.append(count);
    body.append(controls);
    const scopes = new Map();
    for (const item of draft.items) {
      const line = el("div");
      line.className = "item";
      const label = el("label");
      const check = el("input");
      check.type = "checkbox";
      check.checked = item.checked;
      checks.set(item, check);
      check.onchange = () => { item.checked = check.checked; refresh(); };
      label.append(check, " " + item.kind + " · " + (item.name || "(unnamed)") +
        (item.uid ? " [" + item.uid + "]" : "") + " · " + [...item.actions].join(", ") +
        (item.library ? " · " + item.library : ""));
      line.append(label);
      if (item.type === "extension") {
        const field = el("label", "Tag scope (optional): ");
        field.className = "scope";
        const input = el("input");
        input.placeholder = "tag UIDs or none";
        input.value = item.scope;
        input.oninput = () => { item.scope = input.value; refresh(); };
        field.append(input);
        line.append(field);
        scopes.set(item, field);
      }
      body.append(line);
    }
    body.append(el("h3", "Excel row preview"));
    const table = el("table");
    const editors = new Map();
    for (const heading of headings) {
      const row = el("tr");
      const cell = el("td");
      const input = el("textarea");
      input.setAttribute("aria-label", heading);
      const reset = el("button", "Reset");
      reset.setAttribute("aria-label", "Reset " + heading);
      reset.onclick = () => { draft.edits.delete(heading); refresh(); input.focus(); };
      input.oninput = () => { draft.edits.set(heading, input.value); reset.hidden = false; status.textContent = ""; };
      cell.append(input, reset);
      row.append(el("th", heading), cell);
      table.append(row);
      editors.set(heading, {input, reset});
    }
    const footer = el("footer");
    const copy = el("button", "Copy Excel row");
    copy.className = "copy";
    const status = el("span");
    status.setAttribute("role", "status");
    footer.append(copy, status);
    body.append(table, footer);

    function refresh() {
      const selected = draft.items.filter(i => i.checked);
      const tags = selected.filter(i => i.type === "tag");
      const names = new Set();
      let added = tags.some(i => i.added);
      for (const [item, field] of scopes) {
        field.hidden = !item.checked || !(item.added || tags.some(t => t.library === item.library));
      }
      for (const i of selected) {
        if (i.type === "extension") {
          if (i.added && /^none$/i.test(i.scope.trim())) added = true;
          const ids = i.scope.split(",").map(s => s.trim());
          if (tags.some(t => t.uid && t.library === i.library && ids.includes(t.uid))) continue;
        }
        if (!i.name) continue;
        if (i.type === "loadrule") names.add("Load Rule: " + i.name.replace(/^\s*(?:load\s+rule\s*:\s*)+/i, ""));
        else if (["extension", "tag"].includes(i.type)) names.add(i.name);
      }
      const uidLines = [];
      for (const [type,label] of [["extension","extensions"],["tag","tags"],["loadrule","load rules"]]) {
        const ids = new Set(selected.filter(i => i.type === type && i.uid).map(i => i.uid));
        if (ids.size) uidLines.push(label + ": " + [...ids].join(", "));
      }
      const last = selected.reduce((best,i) => !best || i.revision > best.revision ? i : best, null);
      const date = last?.revision || "";
      const consultant = String(last?.operator || "").split("@")[0].replace(/\./g," ")
        .toLowerCase().replace(/(^|[\s'-])\p{L}/gu, part => part.toUpperCase());
      const values = {
        "CHANGE DATE": date && [date.slice(0,4), date.slice(4,6), date.slice(6,8)].join("-"),
        Consultant: consultant, STATUS: "DEV", CHANGE: selected.length ? (added ? "Added" : "Adjusted") : "",
        TAG: [...names].join("\n"), COMMENTS: draft.comment, "UUIDS CHANGED": uidLines.join("\n"), VERSION: draft.label
      };
      for (const [heading, {input, reset}] of editors) {
        input.value = draft.edits.get(heading) ?? values[heading] ?? "";
        input.rows = Math.min(7, Math.max(1, input.value.split("\n").length));
        reset.hidden = !draft.edits.has(heading);
      }
      count.textContent = selected.length + " of " + draft.items.length + " included";
      copy.disabled = draft.items.length > 0 && !selected.length;
      status.textContent = "";
    }

    copy.onclick = async () => {
      const values = headings.map(h => editors.get(h).input.value);
      const text = values.map(v => /["\t\r\n]/.test(v) ? '"' + v.replace(/"/g,'""') + '"' : v).join("\t");
      const html = "<table><tr>" + values.map(v => "<td>" + v.replace(/&/g,"&amp;")
        .replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\r\n?|\n/g,'<br style="mso-data-placement:same-cell">') + "</td>").join("") + "</tr></table>";
      try {
        try {
          await navigator.clipboard.write([new ClipboardItem({
            "text/html": new Blob([html], {type:"text/html"}),
            "text/plain": new Blob([text], {type:"text/plain"})
          })]);
        } catch {
          await navigator.clipboard.writeText(text);
        }
        status.textContent = "Copied. Paste into the RELEASE DATE cell.";
      } catch {
        status.textContent = "Clipboard access failed. Allow clipboard access and try again.";
      }
    };
    refresh();
  }

  picker.onchange = () => { change.disabled = picker.value === current?.id; };
  change.onclick = () => show(versions.find(v => v.id === picker.value));
  if (loaded) show(loaded);
  else body.append(el("p", "Loaded revision unavailable in the cache. Choose a version and click Change revision."));
  dialog.onclose = () => dialog.remove();
  document.querySelector("dialog[data-tiq-release-review]")?.remove();
  document.body.append(dialog);
  dialog.showModal();
})();
