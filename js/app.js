"use strict";

const telegram = window.Telegram?.WebApp;
const byId = id => document.getElementById(id);
const make = articleElement;
const icons = {
  tool: "M21 7a6 6 0 0 1-8 7l-7 7a2.8 2.8 0 0 1-4-4l7-7a6 6 0 0 1 8-8l-4 4 4 4z",
  home: "M3 10l9-8 9 8v11h-6v-8H9v8H3z",
  book: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
  box: "M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
  spark: "M10 3Q11 12 19 13 11 14 10 22 9 14 1 13 9 12 10 3zM19 2v6m-3-3h6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zM15 15l6 6",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  close: "M6 6l12 12M6 18L18 6",
  star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z",
  back: "M19 12H5m7 7-7-7 7-7",
  errors: "M12 3 2 21h20zM12 10v4m0 3v.2",
  module_repair: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
  test_mode: "M2 12h5l3-9 4 18 3-9h5",
  other_tech: "M5 2h14v20H5zM5 8h14M8 5h2M16 15a4 4 0 1 1-8 0 4 4 0 1 1 8 0z",
  other: "M5 2h10l4 4v16H5zM9 11h6m-6 5h6"
};
function draw(node, name) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  path.setAttribute("aria-hidden", "true");
  path.setAttribute("viewBox", "0 0 24 24");
  const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
  shape.setAttribute("d", icons[name] || icons.book);
  path.append(shape);
  node.replaceChildren(path);
}
document.querySelectorAll("[data-icon]").forEach(node => draw(node, node.dataset.icon));

const scheme = matchMedia("(prefers-color-scheme: dark)");
function syncTheme() {
  document.documentElement.dataset.theme = telegram?.themeParams?.bg_color
    ? telegram.colorScheme
    : scheme.matches ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor;
}
scheme.addEventListener?.("change", syncTheme);
scheme.addListener?.(syncTheme);
telegram?.onEvent("themeChanged", syncTheme);
syncTheme();
telegram?.ready();
telegram?.expand();

const sectionInfo = {
  errors: {title:"Коды ошибок", group:"Производители", icon:"errors"},
  module_repair: {title:"Ремонт модулей", group:"Производители", icon:"module_repair"},
  test_mode: {title:"Сервисные режимы", group:"Производители", icon:"test_mode"},
  other_tech: {title:"Другая техника", group:"Тип техники и группы", icon:"other_tech"},
  other: {title:"Технические материалы", group:"Темы", icon:"other"}
};
const sectionOrder = Object.keys(sectionInfo);
const STORAGE = {
  favorites: "repairbase.favorites.v2",
  recent: "repairbase.recent.v2",
  search: "repairbase.search-history.v2",
  lastRead: "repairbase.last-read.v2"
};
function readLocal(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

const storedFavorites = readLocal(STORAGE.favorites, []);
const favoriteIds = new Set(Array.isArray(storedFavorites) ? storedFavorites : []);
const storedRecent = readLocal(STORAGE.recent, []);
let recentIds = Array.isArray(storedRecent) ? storedRecent : [];
const storedSearches = readLocal(STORAGE.search, []);
let searchHistory = Array.isArray(storedSearches) ? storedSearches : [];
let articleById = new Map();
let currentPage = "home";
let readerReturnPage = "home";
let readerReturnScroll = 0;
let currentArticle = null;
let catalogLevel = 0;
let catalogSection = "";
let catalogGroup = "";
let searchTimer = 0;
let loaded = false;
const searchInput = byId("knowledge-search");

function button(label, action, className = "") {
  const node = make("button", label, className);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}
function sectionLabel(key) { return sectionInfo[key]?.title || "Справочник"; }
function getArticleTitle(article) { return article.topic || article.blocks.find(block => block?.title)?.title || article.model; }
function countArticles(number) {
  const last = number % 10;
  const word = number % 100 >= 11 && number % 100 <= 14 ? "статей"
    : last === 1 ? "статья" : last >= 2 && last <= 4 ? "статьи" : "статей";
  return `${number} ${word}`;
}
function setPage(id, options = {}) {
  currentPage = id;
  document.querySelectorAll(".page").forEach(page => page.classList.toggle("active", page.id === id));
  const selected = id === "reader" ? readerReturnPage : id;
  document.querySelectorAll("nav button[data-page]").forEach(item => {
    const active = item.dataset.page === selected;
    item.setAttribute("aria-current", active ? "page" : "false");
  });
  const canGoBack = id !== "home" || (id === "knowledge" && catalogLevel > 0);
  byId("global-back").hidden = !canGoBack;
  if (telegram?.BackButton) canGoBack ? telegram.BackButton.show() : telegram.BackButton.hide();
  if (options.scroll !== false) window.scrollTo(0, 0);
}
function navigate(id) {
  if (id === "knowledge" && currentPage !== "knowledge") {
    catalogLevel = 0;
    catalogSection = "";
    catalogGroup = "";
    renderCatalog();
  }
  if (id === "favorites") renderFavorites();
  setPage(id);
}

function makeArticleRow(article, detail = "", query = "") {
  const item = button("", () => openArticle(article), "article-row");
  const main = make("span", "", "article-row-main");
  const title = make("span", "", "article-row-title");
  appendHighlighted(title, getArticleTitle(article), query);
  main.append(title);
  const meta = detail || `${article.model} · ${sectionLabel(article.section)}`;
  main.append(make("small", meta, "article-row-meta"));
  if (query) {
    const snippet = make("small", "", "article-snippet");
    const excerpt = searchSnippet(article, query);
    appendHighlighted(snippet, excerpt.text, excerpt.term);
    main.append(snippet);
  }
  item.append(main);
  const open = make("span", "", "row-chevron");
  draw(open, "arrow");
  item.append(open);
  return item;
}
function appendHighlighted(container, label, query) {
  const text = String(label || "Без названия");
  const firstWord = normalizeSearch(query).split(/\s+/).find(word => word.length > 1);
  if (!firstWord) {
    container.textContent = text;
    return;
  }
  const position = normalizeSearch(text).indexOf(firstWord);
  if (position < 0 || text.toLocaleLowerCase("ru").indexOf(firstWord) < 0) {
    container.textContent = text;
    return;
  }
  const exactPosition = text.toLocaleLowerCase("ru").indexOf(firstWord);
  container.append(document.createTextNode(text.slice(0, exactPosition)));
  const mark = make("mark", text.slice(exactPosition, exactPosition + firstWord.length));
  container.append(mark, document.createTextNode(text.slice(exactPosition + firstWord.length)));
}

function renderShortcuts() {
  const host = byId("shortcuts");
  host.replaceChildren();
  for (const key of ["errors", "test_mode", "module_repair", "other_tech"]) {
    const item = button("", () => openSection(key), "shortcut");
    const badge = make("span", "", `badge ${key}`);
    draw(badge, sectionInfo[key].icon);
    item.append(badge, make("span", sectionInfo[key].title, "shortcut-title"));
    host.append(item);
  }
}

function renderCatalog() {
  const host = byId("knowledge-results");
  const crumb = byId("catalog-crumb");
  host.replaceChildren();
  crumb.replaceChildren();
  if (!loaded) {
    host.textContent = "Загрузка справочника…";
    return;
  }

  const all = knowledgeArticles;
  if (catalogLevel === 0) {
    crumb.textContent = "Все материалы";
    for (const key of sectionOrder) {
      const entries = all.filter(article => article.section === key);
      if (!entries.length) continue;
      const item = button("", () => openSection(key), "category-row");
      const icon = make("span", "", `badge ${sectionInfo[key].icon}`);
      draw(icon, sectionInfo[key].icon);
      const copy = make("span", "", "category-copy");
      copy.append(make("strong", sectionInfo[key].title), make("small", countArticles(entries.length)));
      item.append(icon, copy);
      const arrow = make("span", "", "row-chevron");
      draw(arrow, "arrow");
      item.append(arrow);
      host.append(item);
    }
    return;
  }

  const entries = all.filter(article => article.section === catalogSection);
  const title = sectionLabel(catalogSection);
  if (catalogLevel === 1) {
    crumb.append(button("Все разделы", () => { catalogLevel = 0; renderCatalog(); }, "crumb-link"), make("span", title, "crumb-current"));
    const groups = new Map();
    for (const article of entries) groups.set(article.model, (groups.get(article.model) || 0) + 1);
    host.append(make("h2", sectionInfo[catalogSection].group));
    for (const [name, number] of [...groups].sort(([a],[b]) => a.localeCompare(b, "ru"))) {
      const item = button("", () => openGroup(name), "category-row");
      const copy = make("span", "", "category-copy");
      copy.append(make("strong", name), make("small", countArticles(number)));
      item.append(copy);
      const arrow = make("span", "", "row-chevron");
      draw(arrow, "arrow");
      item.append(arrow);
      host.append(item);
    }
    return;
  }

  crumb.append(
    button("Все разделы", () => { catalogLevel = 0; renderCatalog(); }, "crumb-link"),
    make("span", " / ", "crumb-separator"),
    button(title, () => { catalogLevel = 1; catalogGroup = ""; renderCatalog(); }, "crumb-link"),
    make("span", " / ", "crumb-separator"),
    make("span", catalogGroup, "crumb-current")
  );
  const groupArticles = entries.filter(article => article.model === catalogGroup);
  host.append(make("p", `${countArticles(groupArticles.length)} · ${sectionInfo[catalogSection].group.toLocaleLowerCase("ru")}`, "group-summary"));
  groupArticles.forEach(article => host.append(makeArticleRow(article)));
}

function openSection(key) {
  catalogSection = key;
  catalogGroup = "";
  catalogLevel = 1;
  renderCatalog();
  setPage("knowledge");
}
function openGroup(name) {
  catalogGroup = name;
  catalogLevel = 2;
  renderCatalog();
  setPage("knowledge");
}

function searchHints(query) {
  const host = byId("search-hints");
  host.replaceChildren();
  if (query) {
    host.append(make("p", "Совпадения в названии, кодах, таблицах и тексте статей", "hint-copy"));
    return;
  }
  if (searchHistory.length) {
    host.append(make("p", "Недавние запросы", "hint-copy"));
    for (const value of searchHistory.slice(0, 6)) {
      const chip = button(value, () => {
        searchInput.value = value;
        runSearch(value);
        searchInput.focus();
      }, "query-chip");
      host.append(chip);
    }
  } else {
    host.append(make("p", "Ищите по коду ошибки, марке, детали или симптому", "hint-copy"));
    const examples = ["F02", "не сливает воду", "NTC", "Bosch тест"];
    examples.forEach(value => host.append(button(value, () => {
      searchInput.value = value;
      rememberQuery(value);
      runSearch(value);
    }, "query-chip")));
  }
}

let shownResults = 0;
let currentMatches = [];
function runSearch(query = searchInput.value) {
  const clean = query.trim();
  byId("clear-search").hidden = !clean;
  searchHints(clean);
  const host = byId("search-results");
  host.replaceChildren();
  if (!clean) return;
  if (!loaded) {
    host.append(make("p", "База загружается…", "lede"));
    return;
  }

  currentMatches = searchKnowledge(clean);
  shownResults = 0;
  if (!currentMatches.length) {
    host.append(make("h2", "Ничего не найдено"), make("p", "Попробуйте код без пробела, другое написание марки или описание симптома.", "lede"));
    return;
  }
  host.append(make("h2", `Результаты · ${countArticles(currentMatches.length)}`));
  appendSearchBatch(clean);
}

function appendSearchBatch(query) {
  const host = byId("search-results");
  const next = currentMatches.slice(shownResults, shownResults + 40);
  const grouped = new Map();
  for (const article of next) {
    if (!grouped.has(article.section)) grouped.set(article.section, []);
    grouped.get(article.section).push(article);
  }
  for (const [key, articles] of grouped) {
    const heading = make("h3", sectionLabel(key), "result-group-heading");
    host.append(heading);
    for (const article of articles) host.append(makeArticleRow(article, article.model, query));
  }
  shownResults += next.length;
  if (shownResults < currentMatches.length) {
    const more = button(`Показать ещё (${currentMatches.length - shownResults})`, () => {
      more.remove();
      appendSearchBatch(query);
    }, "load-more");
    host.append(more);
  }
}

function rememberQuery(value) {
  const query = value.trim();
  if (!query) return;
  searchHistory = [query, ...searchHistory.filter(item => item.toLocaleLowerCase("ru") !== query.toLocaleLowerCase("ru"))].slice(0, 12);
  writeLocal(STORAGE.search, searchHistory);
  renderSearchHistory();
}
function renderSearchHistory() {
  const host = byId("query-history");
  host.replaceChildren();
  if (!searchHistory.length) {
    host.append(make("p", "Запросы появятся здесь после поиска.", "empty-state"));
    return;
  }
  for (const value of searchHistory) {
    host.append(button(value, () => {
      searchInput.value = value;
      runSearch(value);
      navigate("searchPage");
    }, "history-row"));
  }
}

function renderRecent() {
  const host = byId("recent");
  const items = recentIds.map(id => articleById.get(id)).filter(Boolean).slice(0, 5);
  byId("recent-section").hidden = !items.length;
  host.replaceChildren(...items.map(article => makeArticleRow(article)));
  const lastId = readLocal(STORAGE.lastRead, "");
  const last = articleById.get(lastId);
  byId("continue-reading").hidden = !last;
  byId("last-read").replaceChildren(...(last ? [makeArticleRow(last, "Вернуться к последней статье")] : []));
}
function renderFavorites() {
  const host = byId("favorite-results");
  host.replaceChildren();
  const items = [...favoriteIds].map(id => articleById.get(id)).filter(Boolean);
  if (!items.length) host.append(make("p", "Пока пусто. Сохраняйте важные статьи кнопкой со звездой.", "empty-state"));
  else items.forEach(article => host.append(makeArticleRow(article)));
  renderSearchHistory();
}

function updateFavoriteButton() {
  const saved = currentArticle && favoriteIds.has(currentArticle.id);
  const control = byId("favorite-toggle");
  control.setAttribute("aria-pressed", saved ? "true" : "false");
  control.setAttribute("aria-label", saved ? "Убрать из избранного" : "Добавить в избранное");
  control.classList.toggle("is-favorite", Boolean(saved));
  draw(control, "star");
}
function toggleFavorite() {
  if (!currentArticle) return;
  if (favoriteIds.has(currentArticle.id)) favoriteIds.delete(currentArticle.id);
  else favoriteIds.add(currentArticle.id);
  writeLocal(STORAGE.favorites, [...favoriteIds]);
  updateFavoriteButton();
  if (currentPage === "favorites") renderFavorites();
}

function openArticle(article) {
  readerReturnPage = currentPage;
  readerReturnScroll = window.scrollY;
  currentArticle = article;
  recentIds = [article.id, ...recentIds.filter(id => id !== article.id)].slice(0, 8);
  writeLocal(STORAGE.recent, recentIds);
  writeLocal(STORAGE.lastRead, article.id);
  renderRecent();
  updateFavoriteButton();
  const related = relatedKnowledge(article, 5);
  renderArticle(article, byId("article-content"), {related, onOpenArticle: openArticle});
  byId("reader-back-label").textContent = readerReturnPage === "searchPage" ? "К результатам"
    : readerReturnPage === "knowledge" ? "К разделу" : readerReturnPage === "favorites" ? "В избранное" : "На главную";
  setPage("reader");
  if (readerReturnPage === "searchPage") rememberQuery(searchInput.value);
}
function returnFromReader() {
  const previous = readerReturnPage;
  setPage(previous);
  window.scrollTo(0, readerReturnScroll);
  if (previous === "favorites") renderFavorites();
}

function goBack() {
  if (currentPage === "reader") {
    returnFromReader();
    return;
  }
  if (currentPage === "knowledge" && catalogLevel === 2) {
    catalogLevel = 1;
    catalogGroup = "";
    renderCatalog();
    return;
  }
  if (currentPage === "knowledge" && catalogLevel === 1) {
    catalogLevel = 0;
    catalogSection = "";
    renderCatalog();
    return;
  }
  setPage("home");
}

byId("global-back").addEventListener("click", goBack);
byId("reader-back").addEventListener("click", returnFromReader);
byId("favorite-toggle").addEventListener("click", toggleFavorite);
telegram?.BackButton?.onClick(goBack);
byId("header-search").addEventListener("click", () => {
  navigate("searchPage");
  searchInput.focus();
});
document.querySelectorAll("nav button[data-page]").forEach(item => {
  item.addEventListener("click", () => navigate(item.dataset.page));
});
document.querySelectorAll("[data-open]").forEach(item => {
  item.addEventListener("click", () => navigate(item.dataset.open));
});

searchInput.addEventListener("input", () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => runSearch(), 120);
});
byId("search-form").addEventListener("submit", event => {
  event.preventDefault();
  rememberQuery(searchInput.value);
  runSearch();
  searchInput.blur();
});
byId("clear-search").addEventListener("click", () => {
  searchInput.value = "";
  runSearch("");
  searchInput.focus();
});
byId("quick").addEventListener("submit", event => {
  event.preventDefault();
  const value = event.currentTarget.querySelector("input").value.trim();
  if (!value) return;
  searchInput.value = value;
  rememberQuery(value);
  runSearch(value);
  navigate("searchPage");
});
byId("clear-history").addEventListener("click", () => {
  searchHistory = [];
  writeLocal(STORAGE.search, []);
  renderSearchHistory();
});

function renderHome() {
  renderShortcuts();
  renderRecent();
}

async function init() {
  byId("total").textContent = "Загрузка базы знаний…";
  try {
    await loadKnowledge();
  } catch (error) {
    console.error(error);
    byId("total").textContent = "База временно недоступна";
    byId("knowledge-results").replaceChildren(make("p", "Не удалось загрузить базу. Проверьте подключение и повторите попытку.", "lede"), button("Повторить", init, "load-more"));
    return;
  }
  articleById = new Map(knowledgeArticles.map(article => [article.id, article]));
  loaded = true;
  byId("total").textContent = `${countArticles(knowledgeArticles.length)} · пять разделов`;
  renderHome();
  renderCatalog();
  renderFavorites();
  runSearch();
}
init();
