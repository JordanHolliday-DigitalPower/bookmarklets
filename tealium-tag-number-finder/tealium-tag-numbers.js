(() => {
  const manage = window.utui?.data?.manage;
  if (!manage || typeof manage !== "object") return alert("Open a Tealium iQ profile first.");

  // Expected naming: "Google Ads 412 - Purchase". All prefixes share one number space
  // (100-999); a prefix claims every hundred one of its tags sits in. Tags may share a
  // number on purpose (the same tag in several places), so that is not flagged.
  const pattern = /^(.+?)\s+([1-9]\d\d)\s+-\s+(.+)$/;
  const keyOf = prefix => prefix.toLowerCase().replace(/\s+/g, " ");
  const tags = Object.entries(manage).filter(([, t]) => t && typeof t === "object").map(([uid, t]) => {
    const title = String(t.title ?? t.name ?? "").trim();
    const match = title.match(pattern);
    return {
      uid, title,
      status: String(t.status || ""),
      prefix: match ? match[1].trim() : "",
      number: match ? Number(match[2]) : 0,
      name: match ? match[3].trim() : title,
    };
  });
  const numbered = tags.filter(t => t.number);
  const unnumbered = tags.filter(t => !t.number);

  const byNumber = new Map();
  for (const t of numbered) {
    if (!byNumber.has(t.number)) byNumber.set(t.number, []);
    byNumber.get(t.number).push(t);
  }
  const prefixes = new Map();
  for (const t of numbered) {
    const key = keyOf(t.prefix);
    if (!prefixes.has(key)) prefixes.set(key, {key, spellings: new Map(), tags: [], hundreds: new Set()});
    const p = prefixes.get(key);
    p.spellings.set(t.prefix, (p.spellings.get(t.prefix) || 0) + 1);
    p.tags.push(t);
    p.hundreds.add(Math.floor(t.number / 100));
  }
  for (const p of prefixes.values()) {
    p.label = [...p.spellings].sort((a, b) => b[1] - a[1])[0][0];
    p.hundreds = [...p.hundreds].sort((a, b) => a - b);
  }
  const prefixList = [...prefixes.values()].sort((a, b) => a.hundreds[0] - b.hundreds[0] || a.label.localeCompare(b.label));
  const owners = h => prefixList.filter(p => p.hundreds.includes(h));
  const used = n => byNumber.has(n);

  // Free runs in [start, end]: those before the last used number are gaps; the rest is the open tail.
  function gaps(start, end) {
    let last = 0;
    for (let n = start; n <= end; n++) if (used(n)) last = n;
    const runs = [];
    for (let n = start; n <= (last || start - 1); n++) {
      if (used(n)) continue;
      const from = n;
      while (n + 1 <= last && !used(n + 1)) n++;
      runs.push([from, n]);
    }
    return {runs, tail: last && last < end ? [last + 1, end] : !last ? [start, end] : null};
  }
  // Merge consecutive hundreds (e.g. 4 and 5) into one span, 400-599.
  function spans(hundreds) {
    const out = [];
    for (const h of hundreds) {
      const prev = out[out.length - 1];
      if (prev && prev[1] === h * 100 - 1) prev[1] = h * 100 + 99;
      else out.push([h * 100, h * 100 + 99]);
    }
    return out;
  }
  const range = ([a, b]) => a === b ? String(a) : a + "–" + b;

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const field = el("textarea");
      field.value = text;
      root.append(field);
      field.select();
      const ok = document.execCommand("copy");
      field.remove();
      if (!ok) throw new Error("Clipboard unavailable");
    }
  }

  const dialog = el("dialog");
  dialog.dataset.tiqTagNumbers = "";
  dialog.setAttribute("aria-label", "Tealium tag numbers");
  dialog.style.cssText = "width:min(980px,94vw);max-height:90vh;overflow:auto;padding:0;border:1px solid #aeb8c2;border-radius:10px;background:white;color:#18212b";
  const host = el("div");
  dialog.append(host);
  const root = host.attachShadow({mode: "open"});
  const style = el("style");
  style.textContent = [
    ":host{display:block;font:14px/1.45 system-ui;color:#18212b}main{padding:18px 22px}h2,h3,p{margin:6px 0}",
    "h3{margin-top:14px;font-size:14px}button,input,select{font:inherit}button{cursor:pointer;padding:4px 10px}",
    ".bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0}[hidden]{display:none!important}",
    "input[type=search]{flex:1;min-width:200px;padding:4px 8px}.muted{color:#5b6875;font-size:12px}",
    ".layout{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap}.side{flex:1 1 260px;min-width:240px}",
    ".grid{display:flex;flex-wrap:wrap;gap:14px;flex:0 1 auto}",
    ".block h4{margin:0 0 4px;font-size:12px;font-weight:600;max-width:var(--w);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".row{display:flex;gap:2px;margin-bottom:2px;align-items:center}.row b{width:24px;font-size:10px;color:#5b6875;font-weight:500}",
    ".cell{width:var(--c);height:var(--c);border:1px solid #c9d1d9;border-radius:3px;background:#fff;padding:0;font-size:10px;",
    "color:#18212b;display:flex;align-items:center;justify-content:center;position:relative;box-sizing:border-box}",
    ".cell.own{background:#16589b;border-color:#16589b;color:#fff}.cell.other{background:#9aa6b2;border-color:#9aa6b2;color:#fff}",
    ".cell.shared::after{content:'';position:absolute;top:1px;right:1px;width:5px;height:5px;border-radius:50%;background:#f0a020}",
    ".cell.free:hover{background:#e6f0fa}.cell.pick{outline:2px solid #f0a020;outline-offset:1px}",
    ".searching .cell:not(.hit){opacity:.25}.cell.hit{outline:2px solid #d0342c;outline-offset:1px}",
    "ul{list-style:none;padding:0;margin:4px 0}li{padding:2px 0}li button.link{all:unset;cursor:pointer;color:#16589b}",
    "li button.link:hover{text-decoration:underline}.tail{color:#5b6875}.legend span{display:inline-flex;align-items:center;gap:4px;margin-right:12px;font-size:12px}",
    ".legend i{display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid #c9d1d9;position:relative}",
    ".detail{background:#f4f6f8;border-radius:6px;padding:8px 10px;margin-top:10px}code{font-weight:600}",
    "details summary{cursor:pointer;margin-top:14px;font-weight:600}"
  ].join("\n");
  const main = el("main");
  root.append(style, main);

  const head = el("div", null, "bar");
  const heading = el("h2", "Tealium tag numbers");
  heading.style.flex = "1";
  const close = el("button", "Close");
  close.onclick = () => dialog.close();
  head.append(heading, close);

  const controls = el("div", null, "bar");
  const picker = el("select");
  picker.setAttribute("aria-label", "Prefix");
  picker.add(new Option("All prefixes · 100–999", ""));
  for (const p of prefixList) {
    picker.add(new Option(p.label + " · " + spans(p.hundreds).map(range).join(", ") + " · " + p.tags.length + " tags", p.key));
  }
  const search = el("input");
  search.type = "search";
  search.placeholder = "Search title, number or UID";
  search.setAttribute("aria-label", "Search tags");
  const status = el("span", null, "muted");
  status.setAttribute("role", "status");
  controls.append(picker, search, status);

  const legend = el("div", null, "bar legend");
  for (const [cls, text] of [["", "Free (click to copy)"], ["own", "Used"], ["other", "Other prefix"], ["own shared", "Shared number"]]) {
    const swatch = el("i", null, "cell " + cls);
    swatch.style.cssText = "--c:12px";
    const item = el("span");
    item.append(swatch, text);
    legend.append(item);
  }

  const layout = el("div", null, "layout");
  const grid = el("div", null, "grid");
  const side = el("div", null, "side");
  layout.append(grid, side);
  main.append(head, controls, legend, layout);

  if (unnumbered.length) {
    const box = el("details");
    box.append(el("summary", "Tags not named “prefix NNN - name” (" + unnumbered.length + ")"));
    const list = el("ul");
    for (const t of unnumbered.sort((a, b) => a.title.localeCompare(b.title))) {
      list.append(el("li", (t.title || "(untitled)") + " · UID " + t.uid));
    }
    box.append(list);
    main.append(box);
  }

  const cells = new Map();
  let picked = [];
  function tagLine(t) {
    return t.number + " · " + t.prefix + " · " + t.name + " · UID " + t.uid + (t.status && t.status !== "active" ? " · " + t.status : "");
  }
  function pick(from, to) {
    for (const c of picked) c.classList.remove("pick");
    picked = [];
    for (let n = from; n <= to; n++) {
      const c = cells.get(n);
      if (c) { c.classList.add("pick"); picked.push(c); }
    }
    picked[0]?.scrollIntoView({block: "nearest", behavior: "smooth"});
  }
  function copyNumber(n) {
    copyText(String(n))
      .then(() => { status.textContent = "Copied " + n + "."; })
      .catch(() => { status.textContent = "Clipboard access failed."; });
  }
  function showDetail(n) {
    side.querySelector(".detail")?.remove();
    const box = el("div", null, "detail");
    box.append(el("strong", "Number " + n));
    const list = el("ul");
    for (const t of byNumber.get(n)) list.append(el("li", t.prefix + " · " + t.name + " · UID " + t.uid + (t.status && t.status !== "active" ? " · " + t.status : "")));
    box.append(list);
    side.prepend(box);
  }
  function gapLink(run, note) {
    const li = el("li");
    const btn = el("button", range(run), "link");
    btn.onclick = () => { pick(run[0], run[1]); copyNumber(run[0]); };
    btn.title = "Highlight and copy " + run[0];
    li.append(btn, " · " + (run[1] - run[0] + 1) + " free" + (note || ""));
    return li;
  }

  function render() {
    const p = prefixes.get(picker.value);
    const hundreds = p ? p.hundreds : [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const size = p ? 30 : 17;
    grid.replaceChildren();
    cells.clear();
    picked = [];
    for (const h of hundreds) {
      const block = el("div", null, "block");
      block.style.cssText = "--c:" + size + "px;--w:" + (size * 10 + 18 + 26) + "px";
      const names = owners(h).map(o => o.label);
      block.append(el("h4", h * 100 + "–" + (h * 100 + 99) + (names.length ? " · " + names.join(", ") : " · unclaimed")));
      for (let d = 0; d < 10; d++) {
        const row = el("div", null, "row");
        row.append(el("b", String(h * 10 + d)));
        for (let u = 0; u < 10; u++) {
          const n = h * 100 + d * 10 + u;
          const list = byNumber.get(n) || [];
          const cell = el("button", p ? String(n) : null, "cell");
          if (!list.length) {
            cell.classList.add("free");
            cell.title = n + " · free · click to copy";
            cell.onclick = () => copyNumber(n);
          } else {
            const own = !p || list.some(t => keyOf(t.prefix) === p.key);
            cell.classList.add(own ? "own" : "other");
            if (list.length > 1) cell.classList.add("shared");
            cell.title = list.map(tagLine).join("\n");
            cell.onclick = () => showDetail(n);
          }
          cells.set(n, cell);
          row.append(cell);
        }
        block.append(row);
      }
      grid.append(block);
    }

    side.replaceChildren();
    if (p) {
      for (const span of spans(p.hundreds)) {
        const {runs, tail} = gaps(span[0], span[1]);
        side.append(el("h3", "Gaps in " + range(span)));
        const list = el("ul");
        if (!runs.length) list.append(el("li", "No gaps before the last used number.", "muted"));
        for (const run of runs) list.append(gapLink(run));
        if (tail) list.append(Object.assign(gapLink(tail, " (after last)"), {className: "tail"}));
        side.append(list);
        const inSpan = p.hundreds.filter(h => h * 100 >= span[0] && h * 100 <= span[1]);
        const others = [...new Set(inSpan.flatMap(owners))].filter(o => o !== p);
        if (others.length) side.append(el("p", "Also numbered here: " + others.map(o => o.label).join(", "), "muted"));
      }
    } else {
      side.append(el("h3", "Hundreds"));
      const list = el("ul");
      for (let h = 1; h <= 9; h++) {
        const names = owners(h);
        const li = el("li");
        if (!names.length) {
          let end = h;
          while (end < 9 && !owners(end + 1).length) end++;
          li.append(el("span", range([h * 100, end * 100 + 99]) + " · unclaimed", "tail"));
          list.append(li);
          h = end;
          continue;
        }
        const {runs} = gaps(h * 100, h * 100 + 99);
        const count = [...Array(100).keys()].filter(i => used(h * 100 + i)).length;
        li.append(h * 100 + "–" + (h * 100 + 99) + " · ");
        names.forEach((o, i) => {
          const btn = el("button", o.label, "link");
          btn.onclick = () => { picker.value = o.key; render(); };
          li.append(i ? ", " : "", btn);
        });
        li.append(el("span", " · " + count + " used" + (runs.length ? " · " + runs.length + " gap" + (runs.length > 1 ? "s" : "") : ""), "muted"));
        list.append(li);
      }
      side.append(list, el("p", "Pick a prefix to list its gaps.", "muted"));
    }
    applySearch();
  }

  const results = el("ul");
  function applySearch() {
    const q = search.value.trim().toLowerCase();
    grid.classList.toggle("searching", !!q);
    for (const c of cells.values()) c.classList.remove("hit");
    results.remove();
    if (!q) { status.textContent = ""; return; }
    const hits = tags.filter(t => [t.title, t.uid, String(t.number || "")].some(s => s.toLowerCase().includes(q)));
    let shown = 0;
    for (const t of hits) {
      const c = cells.get(t.number);
      if (c) { c.classList.add("hit"); shown++; }
    }
    status.textContent = hits.length + " match" + (hits.length === 1 ? "" : "es") + (shown < hits.length ? " · " + (hits.length - shown) + " outside this view" : "");
    results.replaceChildren(el("h3", "Matches"));
    for (const t of hits.slice(0, 50)) {
      const li = el("li");
      if (t.number) {
        const btn = el("button", tagLine(t), "link");
        btn.onclick = () => {
          if (!cells.has(t.number)) { picker.value = keyOf(t.prefix); render(); }
          pick(t.number, t.number);
        };
        li.append(btn);
      } else li.append(el("span", t.title + " · UID " + t.uid + " · not numbered", "muted"));
      results.append(li);
    }
    if (hits.length > 50) results.append(el("li", "…and " + (hits.length - 50) + " more", "muted"));
    side.prepend(results);
  }
  picker.onchange = render;
  search.oninput = applySearch;

  render();
  dialog.onclose = () => dialog.remove();
  document.querySelector("dialog[data-tiq-tag-numbers]")?.remove();
  document.body.append(dialog);
  dialog.showModal();
  search.focus();
})();
