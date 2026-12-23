"use strict";

const KNOWLEDGE_SECTIONS = ["errors", "module_repair", "other", "other_tech", "test_mode"];
const CYR_TO_LAT = {
  а:"a", б:"b", в:"v", г:"g", д:"d", е:"e", ё:"yo", ж:"zh", з:"z", и:"i", й:"y",
  к:"k", л:"l", м:"m", н:"n", о:"o", п:"p", р:"r", с:"s", т:"t", у:"u", ф:"f",
  х:"kh", ц:"ts", ч:"ch", ш:"sh", щ:"shch", ъ:"", ы:"y", ь:"", э:"e", ю:"yu", я:"ya"
};
const EN_KEYS = "`qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const RU_KEYS = "ёйцукенгшщзхъфывапролджэячсмитьбю";
const EN_TO_RU = new Map([...EN_KEYS].map((key, index) => [key, RU_KEYS[index]]));
const RU_TO_EN = new Map([...RU_KEYS].map((key, index) => [key, EN_KEYS[index]]));

let knowledgeArticles = [];
let tokenArticles = new Map();
let tokenGrams = new Map();
let indexedTokens = new Set();
let indexedBigramTokens = new Map();

function normalizeSearch(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase("ru")
    .replace(/ё/g, "е").replace(/[^a-zа-я0-9]+/g, " ").trim();
}
function transliterateRussian(value) {
  return value.replace(/[а-я]/g, character => CYR_TO_LAT[character] ?? character);
}
function changeKeyboardLayout(value, mapping) {
  return [...value].map(character => mapping.get(character) ?? character).join("");
}
function searchForms(value) {
  const normalized = normalizeSearch(value);
  return [...new Set([
    normalized,
    transliterateRussian(normalized),
    normalizeSearch(changeKeyboardLayout(normalized, EN_TO_RU)),
    normalizeSearch(changeKeyboardLayout(normalized, RU_TO_EN))
  ].filter(Boolean))];
}
function collectSearchText({model, topic, blocks}, result = []) {
  if (model) result.push(String(model));
  if (topic) result.push(String(topic));
  for (const block of blocks || []) {
    if (!block || typeof block !== "object") continue;
    if (block.title) result.push(String(block.title));
    if (block.text) result.push(String(block.text));
    for (const row of block.tableDataArrayList || []) {
      for (const value of row.columnsList || []) {
        if (value !== null && value !== undefined) result.push(String(value));
      }
    }
  }
  return result;
}

function stableArticleId(section, item) {
  if (item.key) return `${section}:${item.key}`;
  const source = JSON.stringify([item.model || "", item.topic || "", item.recyclerData || []]);
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${section}:${(hash >>> 0).toString(36)}`;
}
function addPosting(map, key, article) {
  let entries = map.get(key);
  if (!entries) map.set(key, entries = new Set());
  entries.add(article);
}
function tokenNgrams(token, size) {
  const grams = new Set();
  if (token.length < size) return grams;
  for (let index = 0; index <= token.length - size; index += 1) grams.add(token.slice(index, index + size));
  return grams;
}
function indexArticle(article) {
  for (const token of article.searchTokens) {
    addPosting(tokenArticles, token, article);
    if (indexedTokens.has(token)) continue;
    indexedTokens.add(token);
    for (const gram of tokenNgrams(token, 2)) addPosting(tokenGrams, gram, token);
    for (const gram of tokenNgrams(token, 3)) addPosting(indexedBigramTokens, gram, token);
  }
}

async function loadKnowledge() {
  const response = await fetch("data/knowledge.json?v=9fe64a303c53");
  if (!response.ok) throw new Error("Ошибка загрузки справочника: " + response.status);
  const database = await response.json();
  const articles = [];
  tokenArticles = new Map();
  tokenGrams = new Map();
  indexedTokens = new Set();
  indexedBigramTokens = new Map();

  for (const section of KNOWLEDGE_SECTIONS) {
    for (const raw of Object.values(database[section] || {})) {
      let items;
      try { items = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { continue; }
      if (!Array.isArray(items)) continue;

      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const model = item.model || "Без названия";
        const topic = item.topic || "";
        const blocks = Array.isArray(item.recyclerData) ? item.recyclerData : [];
        const title = topic || blocks.find(block => block?.title)?.title || model;
        const searchText = collectSearchText({model, topic, blocks}).join(" ");
        const searchNormalized = normalizeSearch(searchText);
        const searchTokens = [...new Set([
          ...searchNormalized.split(/\s+/).filter(Boolean),
          ...normalizeSearch(transliterateRussian(searchNormalized)).split(/\s+/).filter(Boolean)
        ])];
        const article = {
          id: stableArticleId(section, item), section, model, topic, title, blocks,
          searchText, searchNormalized, searchTokens,
          modelForms: searchForms(model), titleForms: searchForms(title)
        };
        articles.push(article);
        indexArticle(article);
      }
    }
  }
  knowledgeArticles = articles;
  return articles;
}

function editDistanceAtMost(left, right, limit) {
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  let twoRowsBack = null;
  let previous = Array.from({length: right.length + 1}, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    let minimum = row;
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1)
      );
      if (row > 1 && column > 1 && left[row - 1] === right[column - 2] && left[row - 2] === right[column - 1]) {
        current[column] = Math.min(current[column], twoRowsBack[column - 2] + 1);
      }
      minimum = Math.min(minimum, current[column]);
    }
    if (minimum > limit) return limit + 1;
    twoRowsBack = previous;
    previous = current;
  }
  return previous[right.length];
}

function tokensContaining(form) {
  if (form.length === 1) return tokenArticles.has(form) ? [form] : [];
  const size = form.length === 2 ? 2 : 3;
  const grams = tokenNgrams(form, size);
  const gramIndex = size === 2 ? tokenGrams : indexedBigramTokens;
  const lists = [...grams].map(gram => gramIndex.get(gram)).filter(Boolean);
  if (!lists.length) return [];
  lists.sort((a, b) => a.size - b.size);
  const candidates = lists[0];
  const result = [];
  for (const token of candidates) {
    if (token.includes(form) && [...grams].every(gram => tokenNgrams(token, size).has(gram))) result.push(token);
  }
  return result;
}
function fuzzyTokens(form) {
  if (form.length < 4) return [];
  const limit = form.length >= 8 ? 2 : 1;
  const nearby = new Set();
  for (const gram of tokenNgrams(form, 2)) {
    for (const token of tokenGrams.get(gram) || []) nearby.add(token);
  }
  const result = [];
  for (const token of nearby) {
    if (Math.abs(token.length - form.length) > limit) continue;
    if (editDistanceAtMost(form, token, limit) <= limit) result.push(token);
  }
  return result;
}
function candidatesForWord(forms) {
  const candidates = new Map();
  for (const form of forms) {
    for (const token of tokensContaining(form)) {
      const score = token === form ? 5 : 3;
      for (const article of tokenArticles.get(token) || []) {
        candidates.set(article, Math.max(candidates.get(article) || 0, score));
      }
    }
  }
  if (candidates.size) return candidates;
  for (const form of forms) {
    for (const token of fuzzyTokens(form)) {
      for (const article of tokenArticles.get(token) || []) {
        candidates.set(article, Math.max(candidates.get(article) || 0, 1));
      }
    }
  }
  return candidates;
}
function searchKnowledge(query) {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const byWord = words.map(word => candidatesForWord(searchForms(word)));
  if (byWord.some(matches => matches.size === 0)) return [];
  byWord.sort((a, b) => a.size - b.size);

  const results = [];
  for (const [article, firstScore] of byWord[0]) {
    let score = firstScore;
    let matched = true;
    for (let index = 1; index < byWord.length; index += 1) {
      const wordScore = byWord[index].get(article);
      if (wordScore === undefined) { matched = false; break; }
      score += wordScore;
    }
    if (!matched) continue;
    for (const word of words) {
      const forms = searchForms(word);
      if (forms.some(form => article.titleForms.some(title => title.includes(form)))) score += 12;
      else if (forms.some(form => article.modelForms.some(model => model.includes(form) || model === form))) score += 8;
    }
    results.push({article, score});
  }
  return results.sort((a, b) => b.score - a.score || a.article.title.localeCompare(b.article.title, "ru"))
    .map(result => result.article);
}

function searchSnippet(article, query, width = 110) {
  const text = article.searchNormalized || "";
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  let position = -1;
  let snippetTerm = words[0] || "";
  for (const form of searchForms(query)) {
    const found = text.indexOf(form);
    if (form.length > 1 && found >= 0) {
      position = found;
      snippetTerm = form.split(/\s+/)[0];
      break;
    }
  }
  if (position < 0 && words[0]?.length >= 4) {
    const near = article.searchTokens.find(token =>
      Math.abs(token.length - words[0].length) <= 1 && editDistanceAtMost(words[0], token, 1) <= 1
    );
    if (near) { position = text.indexOf(near); snippetTerm = near; }
  }
  if (position < 0) return {text:"", term:""};
  const start = Math.max(0, position - 34);
  const end = Math.min(text.length, position + width - 34);
  return {text:`${start ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`, term:snippetTerm};
}

function relatedKnowledge(article, limit = 5) {
  if (!article.model || article.model === "Без названия") return [];
  return knowledgeArticles
    .filter(candidate => candidate.id !== article.id && candidate.section === article.section && candidate.model === article.model)
    .slice(0, limit);
}
