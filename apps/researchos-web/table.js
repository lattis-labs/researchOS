"use strict";
/* Sortable paper table, used by the Papers page and by the Surveys and Research papers tabs of each area. */

/* Citations per year since publication, counting anything under a year as one year. Softens the head start of older papers. */
const perYear = p => (p.citations || 0) / Math.max(1, (Date.parse(R.citationDate) - when(p)) / 31557600000);
const byText = get => (a, b) => get(a).localeCompare(get(b), "en", {sensitivity: "base", numeric: true});
const SORTS = {
  newest: ["Newest first", (a, b) => when(b) - when(a)],
  oldest: ["Oldest first", (a, b) => when(a) - when(b)],
  cited: ["Most popular (citations)", (a, b) => (b.citations || 0) - (a.citations || 0)],
  least: ["Least cited", (a, b) => (a.citations || 0) - (b.citations || 0)],
  rate: ["Most cited per year", (a, b) => perYear(b) - perYear(a)],
  slow: ["Least cited per year", (a, b) => perYear(a) - perYear(b)],
  title: ["Title A to Z", byText(p => p.title)],
  titlez: ["Title Z to A", (a, b) => byText(p => p.title)(b, a)],
  author: ["First author A to Z", byText(p => p.authors)],
  authorz: ["First author Z to A", (a, b) => byText(p => p.authors)(b, a)],
  area: ["Area A to Z", byText(p => topics[p.topics[0]]?.name || "~")],
  areaz: ["Area Z to A", (a, b) => byText(p => topics[p.topics[0]]?.name || "~")(b, a)],
  venue: ["Venue A to Z", byText(p => venue(p))],
  venuez: ["Venue Z to A", (a, b) => byText(p => venue(p))(b, a)],
};
const sortPapers = (rows, order) => rows.slice().sort((a, b) => (SORTS[order] || SORTS.newest)[1](a, b) || when(b) - when(a) || byText(p => p.title)(a, b));
/* The menu lists the useful orders. Column headings reach the rest. */
const SORT_MENU = ["oldest", "cited", "rate", "title", "author"].map(k => [k, SORTS[k][0]]);

/* Heading, sort on first click, sort on second click. */
const COLUMNS = [
  ["title", "Title", "title", "titlez"], ["author", "Authors", "author", "authorz"], ["area", "Area", "area", "areaz"], ["venue", "Published in", "venue", "venuez"],
  ["date", "Date", "newest", "oldest"], ["cites", "Citations", "cited", "least"], ["rate", "Per year", "rate", "slow"],
];
function paperTable(rows, order = "newest", inArea = false) {
  if (!rows.length) return "";
  const cols = COLUMNS.filter(([k]) => !inArea || k !== "area");
  const heading = ([k, name, first, second]) => {
    const on = order === first || order === second, down = ["newest", "cited", "rate", "titlez", "authorz", "areaz", "venuez"].includes(order);
    return `<th scope="col" class="c-${k}"${on ? ` aria-sort="${down ? "descending" : "ascending"}"` : ""}><button data-sort="${order === first ? second : first}" data-k="col-${k}"${k === "rate" ? ' title="Citations divided by years since publication"' : ""}>${name}<span aria-hidden="true">${on ? (down ? "↓" : "↑") : ""}</span></button></th>`;
  };
  const cell = {
    title: p => `<a href="#papers/${esc(p.id)}">${esc(p.title)}</a>${p.survey && !inArea ? ' <span class="kind">Survey</span>' : ""}`,
    author: p => `<span title="${esc(p.authors)}">${esc(firstAuthor(p))}</span>`,
    area: p => p.topics.length ? link("topics/" + p.topics[0], topics[p.topics[0]].name, "quiet") : "",
    venue: p => `<span class="clamp" title="${esc(p.venue)}">${esc(venue(p))}</span>`,
    date: p => esc(showDate(p)),
    cites: p => (p.citations ?? 0).toLocaleString("en-US"),
    rate: p => Math.round(perYear(p)).toLocaleString("en-US"),
  };
  return `<table class="papers"><thead><tr>${each(cols, heading)}</tr></thead><tbody>${each(sortPapers(rows, order), p => `<tr data-open="${esc(p.id)}">${each(cols, ([k]) => `<td class="c-${k}">${cell[k](p)}</td>`)}</tr>`)}</tbody></table>`;
}

/* ---------- Papers page ---------- */
const libraryTable = () => reversed(state.filters) ? empty("From must be on or before To.", action("Clear filters", "clear-filters"))
  : paperTable(filteredPapers(), state.filters.order || "newest") || empty("No papers match these filters.", action("Clear filters", "clear-filters"));
function libraryPage() {
  const used = R.sources.filter(s => inSource(s.id).length), more = ["source", "kind", "from", "to"];
  return `${head("Papers", "Published work by the most cited researchers in each area. Select a heading to sort, or a row to open the paper.")}
    <div class="library-bar">
      <input class="field" type="search" id="f-q" data-filter="q" data-k="f-q" placeholder="Search title, author, venue or lab" aria-label="Search papers" value="${esc(state.filters.q)}" autocomplete="off">
      ${select("order", "Newest first", SORT_MENU)}
      ${select("topic", "All areas", R.topics.map(t => [t.id, t.name]))}
      ${select("category", "Surveys and research", [["survey", "Surveys only"], ["research", "Research only"]])}
    </div>
    <div id="paper-subtopics">${subtopicPicker(state.filters.topic, state.filters.subtopic, "filter")}</div>
    <details class="library-more"${more.some(k => state.filters[k]) ? " open" : ""}><summary>More filters</summary>
      <div class="library-bar">${select("source", "All sources", used.map(s => [s.id, s.name]))}${select("kind", "All types", [...new Set(R.papers.map(x => x.kind))].map(k => [k, k]))}${dateFields(state.filters, "filter")}</div>
      <p class="range-note">${dateHint}</p></details>
    <div class="library-count"><p id="paperCount" role="status">${libraryCount()}</p>${action("Reset", "clear-filters", "link")}</div>
    <div id="library">${libraryTable()}</div>
    <p class="caveat">Citations are from OpenAlex, ${esc(day(R.citationDate, {dateStyle: "long"}))}. Per year divides them by the time since publication, so it is approximate for papers dated only by year.</p>`;
}
const libraryCount = () => `${countText()} papers`;

document.addEventListener("click", e => {
  const b = e.target.closest("[data-sort]");
  if (b) {
    const menu = $('[data-browse="order"]'), order = b.dataset.sort;
    if (menu) {
      if (![...menu.options].some(o => o.value === order)) menu.add(new Option(SORTS[order][0], order));
      menu.value = order;
      menu.dispatchEvent(new Event("change", {bubbles: true}));
      return;
    }
    const key = b.dataset.k;
    state.filters.order = order === "newest" ? "" : order;
    applyFilters();
    document.querySelector(`[data-k="${key}"]`)?.focus({preventScroll: true});
    return;
  }
  const row = e.target.closest("tr[data-open]");
  if (row && !e.target.closest("a, button") && !String(getSelection())) go("papers/" + row.dataset.open);
});
