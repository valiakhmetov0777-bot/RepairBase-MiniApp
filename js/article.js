"use strict";

function articleElement(tag, text, className = "") {
  const element = document.createElement(tag);
  if (text !== undefined && text !== null && text !== "") element.textContent = text;
  if (className) element.className = className;
  return element;
}

function appendImage(parent, source, label) {
  if (!source || typeof source !== "string") return;
  if (!source.startsWith("https://")) {
    parent.append(articleElement("small", "Иллюстрация недоступна · " + source, "image-missing"));
    return;
  }
  const image = articleElement("img", "", "article-image");
  image.src = source;
  image.alt = label || "Иллюстрация";
  image.loading = "lazy";
  parent.append(image);
}

async function copyTechnicalValue(value, control) {
  const original = control.textContent;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(String(value).trim());
    } else {
      const fallback = document.createElement("textarea");
      fallback.value = String(value).trim();
      fallback.setAttribute("readonly", "");
      fallback.style.position = "fixed";
      fallback.style.opacity = "0";
      document.body.append(fallback);
      fallback.select();
      const copied = document.execCommand?.("copy");
      fallback.remove();
      if (!copied) throw new Error("Clipboard unavailable");
    }
    control.textContent = "Скопировано";
  } catch {
    control.textContent = "Не удалось скопировать";
  }
  window.setTimeout(() => { control.textContent = original; }, 1400);
}

function renderArticleTable(rows) {
  const wrapper = articleElement("div", "", "table-scroll");
  const table = document.createElement("table");
  table.setAttribute("role", "table");
  rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const cells = row.columnsList || [];
    const images = row.columnsImageList || [];
    cells.forEach((value, cellIndex) => {
      const cell = document.createElement(rowIndex === 0 ? "th" : "td");
      if (rowIndex === 0) cell.setAttribute("scope", "col");
      if (value) cell.append(articleElement("span", String(value), "table-value"));
      const imageUrls = images[cellIndex]?.columnImagesList || [];
      imageUrls.forEach(url => appendImage(cell, url, value));
      if (rowIndex > 0 && cellIndex === 0 && value) {
        const copy = articleElement("button", "Копировать", "copy-value");
        copy.type = "button";
        copy.setAttribute("aria-label", "Скопировать " + String(value));
        copy.addEventListener("click", () => copyTechnicalValue(value, copy));
        cell.append(copy);
      }
      tr.append(cell);
    });
    table.append(tr);
  });
  wrapper.append(table);
  return wrapper;
}

function renderArticle(article, container, actions = {}) {
  container.replaceChildren();
  container.append(
    articleElement("small", article.model, "article-kicker"),
    articleElement("h1", article.title || article.topic || article.model, "article-title")
  );

  const headings = article.blocks
    .map((block, index) => ({block, index}))
    .filter(({block, index}) => block?.title && !(index === 0 && block.title === article.title));

  if (headings.length >= 4) {
    const toc = articleElement("nav", "", "article-toc");
    toc.setAttribute("aria-label", "Оглавление статьи");
    toc.append(articleElement("strong", "В этой статье"));
    const list = document.createElement("div");
    list.className = "toc-links";
    for (const {block, index} of headings) {
      const link = articleElement("button", block.title, "toc-link");
      link.type = "button";
      link.addEventListener("click", () => {
        document.getElementById(`article-block-${index}`)?.scrollIntoView({behavior:"smooth", block:"start"});
      });
      list.append(link);
    }
    toc.append(list);
    container.append(toc);
  }

  article.blocks.forEach((block, index) => {
    if (!block || typeof block !== "object") return;
    if (block.title && !(index === 0 && block.title === article.title)) {
      const heading = articleElement("h2", block.title, "article-section-title");
      heading.id = `article-block-${index}`;
      container.append(heading);
    }
    if (block.text) container.append(articleElement("p", block.text, "article-text"));
    if (Array.isArray(block.tableDataArrayList) && block.tableDataArrayList.length) {
      container.append(renderArticleTable(block.tableDataArrayList));
    }
    appendImage(container, block.image, block.title);
  });

  if (actions.related?.length) {
    const related = articleElement("section", "", "related-section");
    related.append(articleElement("h2", "Ещё по этой группе"));
    related.append(articleElement("p", "Материалы с тем же производителем или тематической группой из базы.", "related-note"));
    for (const item of actions.related) {
      const link = articleElement("button", "", "article-row related-row");
      link.type = "button";
      const copy = articleElement("span", "", "article-row-main");
      copy.append(articleElement("span", item.title, "article-row-title"));
      copy.append(articleElement("small", item.model + " · " + item.section.replaceAll("_", " "), "article-row-meta"));
      link.append(copy);
      link.addEventListener("click", () => actions.onOpenArticle?.(item));
      related.append(link);
    }
    container.append(related);
  }
}
