// Powers the Moves and Abilities explorers. Each page names itself in data-explorer on <body>.
// The whole list loads once, then searching, filtering, and paging happen in the browser.
const API_URL = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 24;
const kind = document.body.dataset.explorer;

const grid = document.getElementById("explorerGrid");
const statusMessage = document.getElementById("statusMessage");
const searchInput = document.getElementById("searchInput");
const sortFilter = document.getElementById("sortFilter");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");
const filters = [...document.querySelectorAll("select[data-field]")];

let allEntries = [];
let filteredEntries = [];
let currentPage = 1;

function titleCase(value = "") {
  return String(value).replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
}

function generationLabel(value) {
  return value ? `Generation ${value.replace("generation-", "").toUpperCase()}` : "Unknown generation";
}

// Replaces PokéAPI's reference markup and the effect chance placeholder.
function cleanText(text = "", chance) {
  return text.replace(/\[([^\]]*)\]\{[^:}]+:([^}]+)\}/g, (match, label, name) => label || titleCase(name))
    .replace(/\$effect_chance/g, chance ?? "").replace(/\s+/g, " ");
}

const idFromUrl = url => Number(url.split("/").filter(Boolean).pop());
const restGet = url => window.PokeApiHelper.fetchJSON(url);
const restMany = (list, callback) => window.PokeApiHelper.mapWithConcurrency(list, 8, callback);

// Creates one list entry per REST result, ready for filter values to be added.
async function restEntries(resource) {
  const { results } = await restGet(`${API_URL}/${resource}?limit=3000`);
  return new Map(results.map(item => [item.name, { id: idFromUrl(item.url), name: item.name, label: titleCase(item.name), effect: "" }]));
}

// Labels entries by walking a short list, such as types, instead of requesting every entry.
async function restGroup(entries, resource, listProperty, field) {
  const { results } = await restGet(`${API_URL}/${resource}?limit=100`);
  await restMany(results, async group => {
    const record = await restGet(group.url);
    record[listProperty].forEach(item => { const entry = entries.get(item.name); if (entry) entry[field] = record.name; });
  });
}

const CONFIGS = {
  moves: {
    cacheKey: "move_catalog_v1",
    detail: entry => `move-details.html?move=${encodeURIComponent(entry.name)}`,
    async graphql() {
      const data = await window.PokeApiHelper.queryGraphQL(`{
        move(order_by: {id: asc}) {
          id name power pp accuracy move_effect_chance
          type { name }
          generation { name }
          movedamageclass { name }
          movenames(where: {language: {name: {_eq: "en"}}}) { name }
          moveeffect { moveeffecteffecttexts(where: {language: {name: {_eq: "en"}}}) { short_effect } }
        }
      }`);
      return data.move.map(move => ({
        id: move.id, name: move.name, label: move.movenames?.[0]?.name || titleCase(move.name),
        type: move.type?.name, damageClass: move.movedamageclass?.name, generation: move.generation?.name,
        power: move.power, accuracy: move.accuracy, pp: move.pp,
        effect: cleanText(move.moveeffect?.moveeffecteffecttexts?.[0]?.short_effect, move.move_effect_chance)
      }));
    },
    async rest() {
      const entries = await restEntries("move");
      await Promise.all([restGroup(entries, "type", "moves", "type"), restGroup(entries, "move-damage-class", "moves", "damageClass"), restGroup(entries, "generation", "moves", "generation")]);
      return [...entries.values()];
    },
    body(entry) {
      const stat = (label, value) => `<div class="fact-box"><span>${label}</span><strong>${value ?? "—"}</strong></div>`;
      return `<div class="type-list">${entry.type ? `<span class="type-badge type-${escapeHTML(entry.type)}">${escapeHTML(entry.type)}</span>` : ""}</div>
        <p class="explorer-meta">${escapeHTML(titleCase(entry.damageClass || ""))}</p>
        <div class="explorer-stats">${stat("Power", entry.power)}${stat("Acc.", entry.accuracy)}${stat("PP", entry.pp)}</div>`;
    }
  },
  abilities: {
    cacheKey: "ability_catalog_v1",
    detail: entry => `ability-details.html?ability=${encodeURIComponent(entry.name)}`,
    async graphql() {
      const data = await window.PokeApiHelper.queryGraphQL(`{
        ability(where: {is_main_series: {_eq: true}}, order_by: {id: asc}) {
          id name
          generation { name }
          abilitynames(where: {language: {name: {_eq: "en"}}}) { name }
          abilityeffecttexts(where: {language: {name: {_eq: "en"}}}) { short_effect }
        }
      }`);
      return data.ability.map(ability => ({
        id: ability.id, name: ability.name, label: ability.abilitynames?.[0]?.name || titleCase(ability.name),
        generation: ability.generation?.name, effect: cleanText(ability.abilityeffecttexts?.[0]?.short_effect)
      }));
    },
    async rest() {
      const entries = await restEntries("ability");
      await restGroup(entries, "generation", "abilities", "generation");
      // IDs above 10000 belong to spin-off games.
      return [...entries.values()].filter(entry => entry.id < 10000);
    },
    body: entry => `<p class="explorer-meta">${escapeHTML(generationLabel(entry.generation))}</p>`
  }
};
const config = CONFIGS[kind];

// Uses one GraphQL request when possible, and saves the list for a day.
function loadCatalog() {
  return window.PokeApiHelper.loadWithCache(config.cacheKey, async () => {
    try {
      const entries = await config.graphql();
      if (!entries.length) throw new Error("The GraphQL service returned nothing.");
      return entries;
    } catch (error) {
      console.warn("Falling back to the PokéAPI REST lookup:", error);
      return (await config.rest()).sort((a, b) => a.id - b.id);
    }
  });
}

// Keeps the search, filters, and page in the address so the view can be restored.
function updateUrl() {
  const url = new URL(window.location.href);
  const values = { q: searchInput.value.trim(), sort: sortFilter.value === "id-asc" ? "" : sortFilter.value, page: currentPage > 1 ? String(currentPage) : "" };
  filters.forEach(select => { values[select.dataset.field] = select.value; });
  Object.entries(values).forEach(([key, value]) => value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
  window.history.replaceState(null, "", url.href);
}

function createCard(entry) {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "explorer";
  return `
    <article class="pokemon-card explorer-card">
      <span class="card-number">#${String(entry.id).padStart(3, "0")}</span>
      <h3 class="card-name">${escapeHTML(entry.label)}</h3>
      ${config.body(entry)}
      <p class="explorer-effect">${escapeHTML(entry.effect)}</p>
      <a class="details-button" href="${escapeHTML(`${config.detail(entry)}&return=${encodeURIComponent(returnUrl.href)}`)}" aria-label="View ${escapeHTML(entry.label)} details">View details <span aria-hidden="true">→</span></a>
    </article>`;
}

function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);
  updateUrl();
  const start = (currentPage - 1) * PAGE_SIZE;
  grid.innerHTML = filteredEntries.slice(start, start + PAGE_SIZE).map(createCard).join("");
  resultCount.textContent = filteredEntries.length.toLocaleString();
  pageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages;
  statusMessage.textContent = filteredEntries.length ? "" : "No results found. Try another search or filter.";
  statusMessage.classList.toggle("hidden", filteredEntries.length > 0);
}

function applyFilters() {
  const query = searchInput.value.trim().toLowerCase();
  filteredEntries = allEntries.filter(entry =>
    (!query || entry.label.toLowerCase().includes(query) || entry.name.includes(query.replace(/\s+/g, "-")) || String(entry.id) === query.replace(/^#/, ""))
    && filters.every(select => !select.value || entry[select.dataset.field] === select.value));
  const [field, direction] = sortFilter.value.split("-");
  filteredEntries.sort((a, b) => {
    if (field === "name") return (direction === "asc" ? 1 : -1) * a.label.localeCompare(b.label);
    // Entries without a number for the chosen field always go last.
    const first = a[field], second = b[field];
    if (first == null || second == null) return (first == null) - (second == null);
    return (direction === "asc" ? first - second : second - first) || a.id - b.id;
  });
  renderPage();
}

function resetAndApply() {
  currentPage = 1;
  applyFilters();
}

searchInput.addEventListener("input", resetAndApply);
[...filters, sortFilter].forEach(select => select.addEventListener("change", resetAndApply));
[[prevButton, -1], [nextButton, 1]].forEach(([button, step]) => button.addEventListener("click", () => {
  currentPage += step;
  renderPage();
  document.getElementById("explorer").scrollIntoView({ behavior: "smooth" });
}));
document.addEventListener("keydown", event => {
  if (event.key === "/" && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) {
    event.preventDefault();
    searchInput.focus();
  }
});

async function initializeExplorer() {
  try {
    allEntries = await loadCatalog();
    const params = new URLSearchParams(window.location.search);
    filters.forEach(select => {
      const field = select.dataset.field;
      const values = [...new Set(allEntries.map(entry => entry[field]).filter(Boolean))];
      // Generations sort by release order rather than alphabetically.
      if (field === "generation") values.sort((a, b) => ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"].indexOf(a.split("-")[1]) - ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"].indexOf(b.split("-")[1]));
      else values.sort();
      select.insertAdjacentHTML("beforeend", values.map(value => `<option value="${escapeHTML(value)}">${escapeHTML(field === "generation" ? generationLabel(value) : titleCase(value))}</option>`).join(""));
      select.value = params.get(field) || "";
      if (select.selectedIndex < 0) select.selectedIndex = 0;
    });
    searchInput.value = params.get("q") || "";
    sortFilter.value = params.get("sort") || "id-asc";
    if (sortFilter.selectedIndex < 0) sortFilter.selectedIndex = 0;
    currentPage = Number.parseInt(params.get("page"), 10) || 1;
    [searchInput, sortFilter, ...filters].forEach(control => { control.disabled = false; });
    applyFilters();
  } catch (error) {
    resultCount.textContent = "—";
    statusMessage.textContent = "Could not load data from PokéAPI. Refresh the page to try again.";
    console.error(error);
  } finally {
    window.PokeApiHelper.signalPageReady();
  }
}

initializeExplorer();
