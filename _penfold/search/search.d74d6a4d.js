// Penfold's search: runs Pagefind's engine and shows results through the page's own markup.
// Each [data-penfold-search] element holds an input[type=search], a [data-search-results]
// list, a <template data-search-result> for one result and optionally a
// <template data-search-section> for a heading within it, a [data-search-status]
// and a [data-search-more] button. With data-search-address, the page's address
// follows the search as ?q=, and a ?q= address searches when the page opens.

let engine;

// Pagefind is loaded the first time someone uses a search box, not with every page.
function pagefind() {
  engine ??= import(new URL("./pagefind.js", import.meta.url)).then(async (module) => {
    await module.options({ excerptLength: 24 });
    module.init();
    return module;
  });
  return engine;
}

const fill = (fragment, name, apply) => {
  for (const element of fragment.querySelectorAll(`[data-result-${name}]`)) apply(element);
};

function result(template, data, sectionTemplate) {
  const fragment = template.content.cloneNode(true);
  fill(fragment, "link", (a) => (a.href = data.url));
  fill(fragment, "title", (e) => (e.textContent = data.meta?.title || data.url));
  // Pagefind escapes excerpts before adding <mark>, so they are safe as HTML.
  fill(fragment, "excerpt", (e) => (e.innerHTML = data.excerpt));
  const sections = fragment.querySelector("[data-result-sections]");
  if (sections && sectionTemplate) {
    for (const sub of data.sub_results.filter((sub) => sub.anchor).slice(0, 3)) {
      sections.append(result(sectionTemplate, { url: sub.url, meta: { title: sub.title }, excerpt: sub.excerpt }));
    }
  }
  return fragment;
}

function words(element, key, values) {
  const text = element.dataset[key] || "";
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? "");
}

for (const root of document.querySelectorAll("[data-penfold-search]")) {
  const input = root.querySelector('input[type="search"]');
  const list = root.querySelector("[data-search-results]");
  const template = root.querySelector("template[data-search-result]");
  const sectionTemplate = root.querySelector("template[data-search-section]");
  const status = root.querySelector("[data-search-status]");
  const more = root.querySelector("[data-search-more]");
  const size = Number(root.dataset.pageSize) || 10;
  const address = root.hasAttribute("data-search-address");
  if (!input || !list || !template) continue;

  let found = [];
  let shown = 0;
  let latest = 0;

  async function show(count) {
    const next = await Promise.all(found.slice(shown, shown + count).map((r) => r.data()));
    for (const data of next) list.append(result(template, data, sectionTemplate));
    shown += next.length;
    if (more) more.hidden = shown >= found.length;
  }

  async function search(query) {
    const asked = ++latest;
    if (address) {
      const url = new URL(location.href);
      if (query) url.searchParams.set("q", query);
      else url.searchParams.delete("q");
      history.replaceState(history.state, "", url);
    }

    if (!query.trim()) {
      found = [];
      shown = 0;
      list.replaceChildren();
      if (status) status.textContent = "";
      if (more) more.hidden = true;
      return;
    }
    const response = await (await pagefind()).debouncedSearch(query, {}, 150);
    // A later search has started since, or the box was cleared.
    if (response === null || asked !== latest) return;
    found = response.results;
    shown = 0;
    list.replaceChildren();
    if (status) {
      const key = found.length === 0 ? "none" : found.length === 1 ? "one" : "many";
      status.textContent = words(status, key, { count: found.length, query });
    }
    await show(size);
  }

  // Up and down move between the results' links, and from the box into them.
  root.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const links = [...list.querySelectorAll("a[href]")];
    if (!links.length) return;
    const at = links.indexOf(document.activeElement);
    if (at === -1 && document.activeElement !== input) return;
    event.preventDefault();
    if (event.key === "ArrowDown") (links[at + 1] ?? links[at])?.focus();
    else if (at <= 0) input.focus();
    else links[at - 1].focus();
  });

  input.addEventListener("focus", () => pagefind(), { once: true });
  input.addEventListener("input", () => search(input.value));
  input.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    search(input.value);
  });
  more?.addEventListener("click", () => show(size));
  if (more) more.hidden = true;

  const query = address && new URL(location.href).searchParams.get("q");
  if (query) {
    input.value = query;
    search(query);
  }
}
