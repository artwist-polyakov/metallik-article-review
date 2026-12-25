import type { Article, Pair, Catalog, Choice, Decision } from "./model";
import { totals, options as firstOptions, parseReport, report, type Decisions, type References } from "./review";
import { Approval, approvalOptions } from "./approval";
import missingIds from "./unavailable.json";
import initialPaths from "./defaults.json";
const missing = new Set(missingIds);
const second = document.body.dataset.round === "2";
const options = second ? approvalOptions : firstOptions;
const headingText = second ? "Согласование изображений" : "Проверка изображений";
const rightLabel = second ? "Новый вариант" : "Вариант SEO";
let approval:Approval | undefined;
const articleLink = (a: Article) => "https://metallik.ru" + a.url;

const shapes: Record<string, string> = {
  edit: '<path d="m15 5 4 4M4 20l4.5-.8L21 6.7a2 2 0 0 0 0-2.8l-.9-.9a2 2 0 0 0-2.8 0L4.8 15.5z"/>' ,
  comment: '<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z"/><path d="M8 9h8m-8 4h5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  keys: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M9 15h6"/>',
  left: '<path d="m14.5 6-6 6 6 6"/>',
  right: '<path d="m9.5 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  link: '<path d="M6 18 18 6M6.5 6H18v11.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 18 5-5 3 3 4-5 5 5"/>',
  cover: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 14h18M7 17.5h5m-8-5L9 8l4 4 3-3 5 5"/>',
  side: '<rect x="2" y="4" width="8" height="16" rx="1.6"/><rect x="14" y="4" width="8" height="16" rx="1.6"/>',
  split: '<path d="M12 2v20M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M16 5h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4M7 10l-2 2 2 2M17 10l2 2-2 2"/>',
  expand: '<path d="M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5"/>',
  check: '<path d="m4.5 12 5 5L20 6.5" stroke-width="2.3"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  layers: '<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  handle: '<path d="m8 9-3 3 3 3m8-6 3 3-3 3"/>',
};
const icon = (name: string) => `<svg aria-hidden="true" viewBox="0 0 24 24">${shapes[name]}</svg>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const normalize = (s: string) => s.toLowerCase().replaceAll("ё", "е").trim();
const plural = (n: number, forms: string[]) =>
  n + " " + forms[(n % 100 >= 11 && n % 100 <= 14) ? 2 : n % 10 === 1 ? 0 : [2,3,4].includes(n % 10) ? 1 : 2];
const kb = (n: number) => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " КБ" :
  (n / 1048576).toFixed(1).replace(".", ",") + " МБ";
const keyFor = (p:Pair) => approval?.key(p.path) ?? p.path;
const position = (p: Pair) => p.slot === 0 ? "Обложка" : "В тексте №" + p.slot;
const label = (p: Pair) => [p,...p.copies??[]].map(position).join(" · ");
const list = el("list"), workspace = el("workspace"), cards = el("pairs");
const search = el<HTMLInputElement>("search"), filter = el<HTMLSelectElement>("filter");
const viewer = el<HTMLDialogElement>("viewer"), help = el<HTMLDialogElement>("shortcuts");
const prev = el<HTMLButtonElement>("prev"), next = el<HTMLButtonElement>("next");
const summary = el<HTMLDialogElement>("summary");
const results = el<HTMLButtonElement>("results");
const undecided = el<HTMLButtonElement>("undecided");
const original = el<HTMLAnchorElement>("original");
const uses: References = new Map();
let dataset = "", storageKey = "";
let notes: Decisions = new Map();
const rows = new Map<Article, HTMLButtonElement>();
let all: Article[] = [], visible: Article[] = [], current: Article | undefined;
let split = false;
let viewedSlot = 0;
let viewMode = "after";
let activeSlot: number | undefined;
let activeScroll = 0;
const heading = document.querySelector<HTMLElement>(".heading")!;

function warn(message: string) {
  el("notice").textContent = message;
  el("notice").hidden = false;
}
function readState() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === null) {
      notes = approval ? new Map(approval.accepted) : new Map(initialPaths.filter(path => uses.has(path)).map(path => [path,{decision:"fix",comment:""}]));
      return;
    }
    const data: [string, Decision][] = JSON.parse(saved);
    const valid = new Map<string,Decision>();
    for (const [path,item] of data) {
      if (uses.has(path) && typeof item.comment === "string" &&
        (item.decision === null || options.some(([key]) => key === item.decision)))
        valid.set(path, item);
    }
    notes = valid;
  } catch { warn("Не удалось прочитать отметки. Восстановите их из JSON."); }
}
function saveState() {
  try { localStorage.setItem(storageKey, JSON.stringify([...notes])); }
  catch { warn("Браузер не сохранил решения. Скачайте JSON до закрытия страницы."); }
}
function saveNote(p: Pair, partial: Partial<Decision>) {
  const note = {decision:null,comment:"", ...notes.get(keyFor(p)), ...partial};
  if (note.decision || note.comment) notes.set(keyFor(p),note);
  else notes.delete(keyFor(p));
  saveState();
}
const decision = (p: Pair) => notes.get(keyFor(p))?.decision ?? "pending";
const reviewed = (a: Article) => a.pairs.length > 0 && a.pairs.every(p => decision(p) !== "pending");
function filterPair(p:Pair) {
  return filter.value === "comment" ? !!notes.get(keyFor(p))?.comment : decision(p) === filter.value;
}
function matchesArticle(a: Article) {
  switch (filter.value) {
    case "all": return true;
    case "empty": return !a.pairs.length;
    case "missing": return missing.has(a.id);
    case "read": return reviewed(a);
    default: return a.pairs.some(filterPair);
  }
}
function createRows() {
  for (const a of all) {
    const row = document.createElement("button");
    row.className = "row";
    row.title = a.title + " · ID " + a.id;
    row.innerHTML = (a.pairs.length ? `<img loading="lazy" decoding="async" src="thumb/${a.id}.webp${second?"?v=4":""}" alt="">` :
      `<span class="placeholder">${icon("image")}</span>`) +
      `<span class="name">${esc(a.title)}</span><span class="status"></span>`;
    row.onclick = () => select(a);
    rows.set(a, row);
    list.append(row);
    for (const pair of a.pairs) {
      if (!uses.has(keyFor(pair))) uses.set(keyFor(pair), []);
      uses.get(keyFor(pair))!.push({article:a, slot:pair.slot});
    }
  }
  list.insertAdjacentHTML("beforeend", '<div class="noRows" id="noRows" hidden>Ничего не найдено<button class="reset">Сбросить фильтры</button></div>');
}
function refreshList(editing = false) {
  const query = normalize(search.value);
  visible = all.filter(a => ((editing && a===current) || matchesArticle(a)) && (!query ||
    normalize(a.title + " " + a.id + " " + a.url).includes(query) ||
    a.pairs.some(p => [p,...p.copies??[]].some(file=>normalize(file.path).includes(query)))));
  for (const [a, row] of rows) {
    row.hidden = !visible.includes(a);
    const filled = a.pairs.filter(p => decision(p) !== "pending").length;
    const revision = second && a.pairs.some(p=>decision(p)==="revise");
    const badge = revision ? "edit" : reviewed(a) ? "check" : "";
    const status = row.querySelector<HTMLElement>(".status")!;
    status.className = "status " + badge;
    status.innerHTML = badge ? icon(badge) : (filled ? filled + "/" : "") + a.pairs.length;
    status.title = (revision ? "На доработку · " : "") + "Решений " + filled + " из " + a.pairs.length;
  }
  el("count").textContent = String(visible.length);
  el("noRows").hidden = !!visible.length;
  el("filterTitle").textContent = filter.selectedOptions[0].label;
  el("filterTitle").parentElement!.classList.toggle("active", filter.value !== "all");
  const progress = document.querySelector("progress")!;
  const sums = approval?.totals(notes) ?? totals(uses,notes);
  const {pending,total} = sums;
  el("todo").textContent = "revise" in sums ? "На доработку " + sums.revise : "Исправляем " + sums.fix;
  progress.max = total;
  progress.value = total - pending;
  progress.parentElement!.title = "Уникальные изображения. Для повторов достаточно одного решения.";
  el("progress").innerHTML = `<span>Решений </span><b>${progress.value}</b> из ${progress.max}`;
  undecided.disabled = pending === 0;
  if (pending === 0) results.classList.add("finished");
  else results.classList.remove("finished");
}
function updateControls() {
  const index = current ? visible.indexOf(current) : -1;
  for (const [a, row] of rows) row.setAttribute("aria-current", String(current === a));
  el("number").textContent = current ? `${index + 1} из ${visible.length}` : "0 из 0";
  prev.disabled = index <= 0;
  next.disabled = index < 0 || index === visible.length - 1;
  original.hidden = !current;
  if (current) {
    original.href = articleLink(current);
    original.title = current.title + " · " + original.href;
    original.classList.toggle("missing",missing.has(current.id));
    original.querySelector("span")!.textContent = "Открыть статью" + (missing.has(current.id) ? " · 404" : "");
  }
  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(b => {
    b.setAttribute("aria-pressed", String((b.dataset.mode === "split") === split));
    b.disabled = !current?.pairs.length;
  });
}
function showMenu(open: boolean) {
  document.body.classList.toggle("showMenu", open);
  el("menu").setAttribute("aria-expanded", String(open));
}
function select(article?: Article, slot?: number, keepMenu = false) {
  if (!keepMenu) showMenu(false);
  viewer.close();
  current = article;
  activeSlot = undefined;
  heading.textContent = headingText;
  workspace.classList.toggle("noarticle", !current);
  updateControls();
  workspace.scrollTop = 0;
  if (!current) {
    cards.innerHTML = `<div class="blank">${icon("search")}<h2>Нет подходящих статей</h2><button class="reset">Сбросить фильтры</button></div>`;
    history.replaceState(null,"",location.pathname);
    return;
  }
  const a = current;
  const title = el<HTMLAnchorElement>("title");
  title.innerHTML = esc(a.title) + " " + icon("link");
  title.href = articleLink(a);
  document.title = a.title + " · " + headingText;
  el("meta").textContent = plural(a.pairs.length, ["изображение","изображения","изображений"]) + "   ·   ID " + a.id;
  if (missing.has(a.id)) el("meta").insertAdjacentHTML("beforeend", ' <span class="unavailable">На сайте 404</span>');
  cards.innerHTML = a.pairs.length ? a.pairs.map(card).join("") :
    `<div class="blank">${icon("image")}<h2>В обеих выгрузках у статьи нет изображений</h2></div>`;
  const focus = a.pairs.find(p => p.slot === slot) ??
    a.pairs.find(p => search.value && normalize(p.path).includes(normalize(search.value))) ??
    a.pairs.find(filterPair) ??
    a.pairs.find(p => approval?.revised.has(keyFor(p)) && decision(p) === "pending");
  if (focus) moveTo(focus.slot);
  else history.replaceState(null, "", "#" + a.id);
  if (!keepMenu) rows.get(a)!.scrollIntoView({block:"nearest"});
}
function refreshSelection() {
  const index = current ? visible.indexOf(current) : 0;
  refreshList(viewer.open);
  if (current && visible.includes(current)) {
    updateControls();
    updateChoices();
  } else select(visible[Math.min(Math.max(0,index),visible.length - 1)], undefined, true);
}
function applyFilters() {
  refreshList();
  list.scrollTop = 0;
  select(visible[0], undefined, true);
}
function jumpToHash() {
  const [id, part] = location.hash.slice(1).split("/");
  const target = all.find(a => a.id === id);
  if (target && !visible.includes(target)) {
    search.value = ""; filter.value = "all"; refreshList();
  }
  select(target ?? visible[0], Number(part));
}
function focusPair(slot?: number) {
  cards.querySelector(".selected")?.classList.remove("selected");
  activeSlot = slot;
  activeScroll = workspace.scrollTop;
  if (slot !== undefined) el("pair-" + slot).classList.add("selected");
  if (current) history.replaceState(null, "", "#" + current.id + (slot === undefined ? "" : "/" + slot));
}
function moveTo(slot: number) {
  if (!current) return;
  const target = el("pair-" + slot);
  if (slot === current.pairs[0].slot) workspace.scrollTop = 0;
  else workspace.scrollTop += target.getBoundingClientRect().top - workspace.getBoundingClientRect().top - 14;
  focusPair(slot);
}
function nearest() {
  if (viewer.open) return viewedSlot;
  if (activeSlot !== undefined) return activeSlot;
  if (workspace.scrollTop < 8 && current?.pairs.length) return current.pairs[0].slot;
  const {top,height} = workspace.getBoundingClientRect();
  const line = top + height * 0.42;
  let closest = Infinity, slot = 0;
  for (const box of cards.querySelectorAll<HTMLElement>("article")) {
    const r = box.getBoundingClientRect();
    const distance = Math.max(r.top - line, line - r.bottom, 0);
    if (distance < closest) { closest = distance; slot = Number(box.dataset.slot); }
  }
  return slot;
}
function stepArticle(by: number) {
  if (!current) return;
  const a = visible[visible.indexOf(current) + by];
  if (a) select(a);
}
function stepPair(by: number) {
  if (!current) return;
  const p = current.pairs[current.pairs.findIndex(p => p.slot === nearest()) + by];
  if (p) { if (viewer.open) openViewer(p.slot,viewMode); else moveTo(p.slot); }
}
function bySlot(slot: number) { return current?.pairs.find(p => p.slot === slot); }
function choiceButtons(p: Pair) {
  return `<div class="choices" data-pick="${p.slot}" role="group" aria-label="Решение · ${label(p)}">
    ${options.map(([key, title, shape], i) => `<button data-choice="${key}" aria-pressed="${decision(p) === key}" title="${title} (${i+1})">${icon(shape)}${title}</button>`).join("")}
  </div>`;
}
function updateChoices() {
  for (const group of document.querySelectorAll<HTMLElement>("[data-pick]")) {
    const p = bySlot(Number(group.dataset.pick));
    if (!p) continue;
    for (const button of group.querySelectorAll<HTMLButtonElement>("button")) {
      button.setAttribute("aria-pressed", String(decision(p) === button.dataset.choice));
    }
    const comment = group.closest("article,dialog")?.querySelector<HTMLTextAreaElement>("textarea");
    if (!comment || comment === document.activeElement) continue;
    comment.value = notes.get(keyFor(p))?.comment ?? "";
    if (second) continue;
    const btn = el("comment-" + p.slot);
    btn.classList.toggle("filled",!!comment.value);
    if (comment.value) { comment.hidden = false; btn.setAttribute("aria-expanded","true"); }
  }
}
function choose(slot: number, value: Choice) {
  const p = bySlot(slot);
  if (!p) return;
  if (!viewer.open) focusPair(slot);
  if (value==="revise") {
    const field=(viewer.open ? viewer : el("pair-"+slot)).querySelector("textarea")!;
    field.focus({preventScroll:true});
    field.scrollIntoView({block:"nearest"});
    return;
  }
  if (value==="ok" && notes.get(keyFor(p))?.comment.trim() && !confirm("Подтвердить изображение и убрать замечание?")) return;
  saveNote(p,{decision: decision(p) === value ? null : value, ...(second?{comment:""}:{})});
  refreshSelection();
}
function nextPending() {
  const scope = visible.filter(a => a.pairs.some(p => decision(p) === "pending"));
  if (!scope.length) { filter.value="all"; search.value=""; refreshList(); }
  const queue = visible.flatMap(article => article.pairs.map(pair => ({article,pair})));
  const slot = nearest();
  const start = queue.findIndex(it => it.article === current && it.pair.slot === slot);
  for (let i = 1; i <= queue.length; i++) {
    const target = queue[(start+i)%queue.length];
    if (decision(target.pair) !== "pending") continue;
    if (current === target.article) moveTo(target.pair.slot);
    else select(target.article,target.pair.slot);
    return;
  }
}
function photo(p: Pair, side: "before" | "after") {
  return `<img class="${side}" width="${p.w}" height="${p.h}" src="${esc(p[side])}" alt="${side === "before" ? "Оригинал" : rightLabel} · ${label(p)}" loading="lazy" decoding="async" draggable="false">`;
}
function curtain(p:Pair) {
  return `<div class="curtain" style="--cut:50%">
    ${photo(p,"after")}${photo(p,"before")}<span class="rail"><i>${icon("handle")}</i></span>
    <input type="range" min="0" max="100" value="50" aria-label="Положение шторки, ${label(p)}">
  </div>`;
}
function editor(p:Pair) {
  return `<div class="verdict">
    ${choiceButtons(p)}
    <textarea data-note="${p.slot}" maxlength="2000" rows="2" placeholder="Что исправить? Введите замечание для доработки" aria-label="Что исправить · ${label(p)}">${esc(notes.get(keyFor(p))?.comment ?? "")}</textarea>
  </div>`;
}
function card(p: Pair) {
  const refs = uses.get(keyFor(p))!;
  const comment = notes.get(keyFor(p))?.comment ?? "";
  const shared = refs.length > 1 ? `<details class="shared"><summary title="Где ещё встречается файл">${icon("layers")}${plural(refs.length,["статья","статьи","статей"])}</summary>
    <div><small>Одно решение для всех статей</small>${refs.map(r => `<a href="#${r.article.id}/${r.slot}">${esc(r.article.title)}</a>`).join("")}</div></details>` : "";
  const info = (old:boolean) => `<a class="caption" href="${esc(old?p.before:p.after)}" target="_blank" rel="noopener" title="Открыть исходный файл · ${esc(p.path)}">
      <b>${old?"Оригинал":rightLabel}</b><span>${kb(old?p.oldSize:p.newSize)}</span>${icon("link")}</a>`;
  return `<article id="pair-${p.slot}" data-slot="${p.slot}" style="--shape:${p.w} / ${p.h}">
    <div class="bar">
      <h3>${icon(p.slot?"image":"cover")}${label(p)}</h3>
      <span class="dims" title="${esc(p.path)}">${p.w} × ${p.h} <span>· ${p.path.split(".").pop()!.toUpperCase()}</span></span>
      ${approval?.revised.has(keyFor(p))?'<span class="revision">После правок</span>':""}
      ${shared}
      <div class="actions">${second?"":`<button class="square comment ${comment?"filled":""}" id="comment-${p.slot}" data-comment="${p.slot}" aria-expanded="${!!comment}" title="Комментарий" aria-label="Комментарий">${icon("comment")}</button>`}
      <button class="square" data-view="${split?"split":"after"}" aria-label="Увеличить" title="Увеличить">${icon("expand")}</button></div>
    </div>
    ${split ? curtain(p) : `<div class="duo">${(["before","after"] as const).map(s => `<button class="frame" data-view="${s}" title="Увеличить">${photo(p,s)}</button>`).join("")}</div>`}
    <div class="captions">${info(true)}${info(false)}</div>
    ${p.copies?.filter(c=>c.after!==p.after).map(c=>`<div class="copy">${position(c)} · ${c.w} × ${c.h}
        <a href="${esc(c.before)}" target="_blank" rel="noopener">Оригинал</a>
        <a href="${esc(c.after)}" target="_blank" rel="noopener">Новый вариант</a></div>`).join("")??""}
    ${second?editor(p):`<div class="decisionLine"><span>Что делаем с оригиналом?</span>${choiceButtons(p)}</div>
    <textarea data-note="${p.slot}" rows="2" maxlength="2000" aria-label="Комментарий к изображению" placeholder="Что нужно проверить или исправить?" ${comment?"":"hidden"}>${esc(comment)}</textarea>`}
  </article>`;
}

function changeMode(showSplit: boolean) {
  if (split === showSplit || !current?.pairs.length) return;
  const slot = nearest(), atTop = workspace.scrollTop < 20;
  split = showSplit;
  updateControls();
  cards.innerHTML = current.pairs.map(card).join("");
  if (atTop && activeSlot === undefined) workspace.scrollTop = 0; else moveTo(slot);
}
function openViewer(slot: number, mode: string) {
  const p = bySlot(slot);
  if (!p || !current) return;
  viewedSlot = slot;
  viewMode = mode;
  const i = current.pairs.indexOf(p);
  const panel = mode === "split" ? curtain(p) : photo(p,mode === "before" ? "before" : "after");
  viewer.innerHTML = `
    <div class="viewerBar">
      <div class="viewTitle"><strong>${esc(current.title)}</strong><span>${label(p)} · ${p.w} × ${p.h}</span></div>
      <div class="modes" role="group" aria-label="Что показать">
        ${[["before","Оригинал"],["after",rightLabel],["split","Шторка"]].map(([key,name]) =>
        `<button data-view="${key}" aria-pressed="${mode===key}">${name}</button>`).join("")}
      </div>
      <div class="actions"><a class="square" href="${esc(articleLink(current))}" target="_blank" rel="noopener noreferrer" aria-label="Открыть статью" title="Открыть статью">${icon("link")}</a>
        <button class="square close" aria-label="Закрыть" title="Закрыть (Esc)">${icon("close")}</button>
      </div>
    </div>
    <div class="large" style="--shape:${p.w} / ${p.h}">${panel}</div>
    <div class="viewerFoot">
      ${second?editor(p):choiceButtons(p)}<div class="pager">
      <button class="square" data-dir="-1" aria-label="Предыдущее изображение" ${i === 0 ? "disabled" : ""}>${icon("left")}</button>
      <span>${i + 1} из ${current.pairs.length}</span>
      <button class="square" data-dir="1" aria-label="Следующее изображение" ${i === current.pairs.length - 1 ? "disabled" : ""}>${icon("right")}</button>
    </div></div>`;
  if (!viewer.open) viewer.showModal();
  viewer.focus();
  history.replaceState(null, "", "#" + current.id + "/" + slot);
}
function closeViewer() {
  viewer.close();
  if (current && !matchesArticle(current)) { refreshSelection(); return; }
  if (!current) return;
  const rect = el("pair-" + viewedSlot).getBoundingClientRect();
  const area = workspace.getBoundingClientRect();
  if (rect.bottom > area.bottom + 2 || rect.top < area.top - 2) moveTo(viewedSlot);
  else focusPair(viewedSlot);
}
function displayTotals() {
  const count:Record<string,number> = approval?.totals(notes) ?? totals(uses,notes);
  if (approval) {
    const files=approval.totals(notes,true).total;
    el("scope").textContent = `В подборке ${count.total} фото для ${plural(files,["файла","файлов","файлов"])}. Решение действует для всех копий снимка. В JSON сохраняются все ${plural(approval.originals.length,["файл","файла","файлов"])} и решения первого этапа.`;
  }
  el("totals").innerHTML = `<p><strong>${count.total - count.pending} из ${count.total}</strong> ${second?"фото":"файлов"} с решением</p>
    <dl>${[...options.map(([key,name])=>[name,count[key]]),["Без решения",count.pending]].map(([name,num]) =>
    `<div><dt>${name}</dt><dd>${num}</dd></div>`).join("")}</dl>`;
}
function installReport() {
  const input = el<HTMLInputElement>("jsonFile"), message = el("reportMessage");
  results.disabled = false;
  results.onclick = () => {
    message.textContent = "";
    displayTotals();
    summary.showModal();
  };
  el("save").onclick = () => {
    const data = approval?.export(notes) ?? report(dataset,uses,notes);
    const file = new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = (second ? "metallik-approval-" : "metallik-") + (data.summary.pending ? "draft-" : "review-") +
      data.exportedAt.slice(0,19).replaceAll(":","-") + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    message.textContent = data.summary.pending ? "Скачивается промежуточный файл. Его можно загрузить позже." :
      "JSON с результатами проверки скачивается. Передайте файл координатору.";
  };
  el("load").onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      if (file.size > 8_000_000) throw Error("Слишком большой файл. Выберите JSON из этого сравнения.");
      const content = await file.text();
      const imported = approval?.import(content) ?? parseReport(content,dataset,uses);
      const n = approval?.totals(imported) ?? totals(uses,imported);
      if (notes.size && !confirm(`Заменить все текущие отметки и комментарии данными из файла? В нём решений ${n.total-n.pending} из ${n.total}.`)) return;
      notes = imported;
      saveState();
      const old = current;
      filter.value = "all";
      search.value = "";
      refreshList();
      select(old ?? visible[0]);
      displayTotals();
      message.textContent = "Решения и комментарии загружены.";
    } catch (e) {
      message.textContent = e instanceof Error ? e.message : "Не удалось загрузить файл.";
    }
  };
}
function installControls() {
  workspace.onscroll = () => {
    if (activeSlot !== undefined && Math.abs(activeScroll - workspace.scrollTop) > 2 && !viewer.open) focusPair();
    heading.textContent = current && workspace.scrollTop > el("meta").offsetTop - workspace.offsetTop
      ? current.title : headingText;
  };
  filter.onchange = applyFilters;
  search.oninput = applyFilters;
  search.onkeydown = e => {
    if (e.key === "Enter" && current) { search.blur(); showMenu(false); }
    if (e.key === "Escape") { e.preventDefault(); search.value = ""; applyFilters(); search.blur(); }
  };
  el("menu").onclick = () => showMenu(!document.body.classList.contains("showMenu"));
  el("shade").onclick = () => showMenu(false);
  el("help").onclick = () => help.showModal();
  prev.onclick = () => stepArticle(-1);
  next.onclick = () => stepArticle(1);
  undecided.onclick = nextPending;
  viewer.oncancel = e => { e.preventDefault(); closeViewer(); };
  document.addEventListener("click", event => {
    const target = event.target as HTMLElement;
    for (const shared of document.querySelectorAll<HTMLDetailsElement>("details[open]"))
      if (!shared.contains(target) || target.closest("a")) shared.open = false;
    if (target instanceof HTMLDialogElement && (target === help || target === summary)) {
      const rect = target.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) target.close();
    }
    const button = target.closest("button");
    if (!button) return;
    if (button.classList.contains("reset")) { search.value = ""; filter.value = "all"; applyFilters(); }
    if (button.classList.contains("close")) { if (viewer.open) closeViewer(); else button.closest("dialog")?.close(); }
    const {mode, view, choice, dir, comment} = button.dataset;
    if (mode) changeMode(mode === "split");
    if (view) openViewer(viewer.open ? viewedSlot : Number(button.closest("article")!.dataset.slot), view);
    if (choice) choose(Number(button.closest<HTMLElement>("[data-pick]")!.dataset.pick), choice as Choice);
    if (comment !== undefined) {
      const text = button.closest("article")!.querySelector("textarea")!;
      text.hidden = !text.hidden;
      button.setAttribute("aria-expanded", String(!text.hidden));
      if (!text.hidden) { text.focus({preventScroll:true}); text.scrollIntoView({block:"nearest"}); }
    }
    if (dir) stepPair(Number(dir));
  });
  document.addEventListener("input", e => {
    if (e.target instanceof HTMLTextAreaElement) {
      const slot = Number(e.target.dataset.note);
      const p = bySlot(slot);
      if (p) {
        const comment=e.target.value;
        if (second) {
          saveNote(p,{comment,decision:comment.trim()?"revise":null});
          refreshList(true);
          updateControls();
          updateChoices();
        } else {
          saveNote(p,{comment});
          el("comment-" + slot).classList.toggle("filled", !!comment);
        }
      }
      return;
    }
    const slider = e.target as HTMLInputElement;
    if (slider.type !== "range") return;
    slider.parentElement!.style.setProperty("--cut",slider.value + "%");
    const article = slider.closest("article");
    if (article && activeSlot !== Number(article.dataset.slot)) focusPair(Number(article.dataset.slot));
  });
  document.addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey || help.open || summary.open || e.defaultPrevented) return;
    if (e.key === "Escape" && !viewer.open) { showMenu(false); return; }
    const target = e.target as HTMLElement;
    if (target.matches('input:not([type=range]), select, textarea')) return;
    if (target.matches('input[type=range]') && e.key.startsWith("Arrow")) return;
    if (e.code === "Slash" && !viewer.open) { showMenu(true); search.focus(); search.select(); }
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") stepPair(e.key === "ArrowUp" ? -1 : 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (viewer.open) openViewer(viewedSlot, e.key === "ArrowLeft" ? "before" : "after");
      else stepArticle(e.key === "ArrowLeft" ? -1 : 1);
    } else if (e.code === "KeyN" && !viewer.open && !e.repeat) undecided.click();
    else if (/^[12]$/.test(e.key) && !e.repeat) choose(nearest(),options[Number(e.key)-1][0]);
    else if (e.code === "KeyS" && !e.repeat) {
      if (viewer.open) openViewer(viewedSlot,viewMode === "split" ? "after" : "split");
      else changeMode(!split);
    } else return;
    e.preventDefault();
  });
  window.onhashchange = jumpToHash;
  window.onstorage = e => {
    if (!e.key || e.key === storageKey) { readState(); refreshSelection(); if (summary.open) displayTotals(); }
  };
}
async function init() {
  document.querySelectorAll<HTMLElement>("[data-icon]").forEach(node => node.innerHTML = icon(node.dataset.icon!));
  document.addEventListener("error", e => {
    const image = e.target;
    if (image instanceof HTMLImageElement) {
      image.classList.add("failed");
      image.alt = "Не удалось загрузить изображение";
    }
  }, true);
  const result = await fetch(second ? "../catalog.json" : "catalog.json");
  if (!result.ok) throw Error("Ошибка чтения каталога");
  const catalog:Catalog = await result.json();
  all = catalog.articles;
  dataset = catalog.dataset;
  storageKey = "metallik:originals:v1:" + dataset;
  if (second) {
    const response=await fetch("batch.json?v=4",{cache:"no-cache"});
    if (!response.ok) throw Error("Не удалось загрузить список новых версий.");
    approval=new Approval(catalog,await response.json());
    all=approval.articles;
    const versions=all.flatMap(a=>a.pairs.flatMap(p=>[p,...p.copies??[]]
      .map(file=>keyFor(file)+":"+file.afterSha256))).sort().join(",");
    const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(versions));
    storageKey="metallik:approval:v2:"+dataset+":"+Array.from(new Uint8Array(hash)).join("-");
  }
  createRows();
  readState();
  installReport();
  refreshList();
  jumpToHash();
  installControls();
}
init().catch(e => {
  console.error(e);
  cards.textContent = "Не удалось открыть список статей. Проверьте соединение и обновите страницу.";
});
