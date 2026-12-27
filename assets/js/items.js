// Item explorer: loads the whole item list once, then searches and filters it in the browser.
const API_URL = "https://pokeapi.co/api/v2";
const SPRITE_URL = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items";
const PAGE_SIZE = 24;
const CACHE_KEY = "item_catalog_v1";

const grid = document.getElementById("itemGrid");
const statusMessage = document.getElementById("statusMessage");
const searchInput = document.getElementById("searchInput");
const pocketFilter = document.getElementById("pocketFilter");
const categoryFilter = document.getElementById("categoryFilter");
const attributeFilter = document.getElementById("attributeFilter");
const sortFilter = document.getElementById("sortFilter");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

let allItems = [];
let filteredItems = [];
let currentPage = 1;

// Friendlier wording for the game's bag pockets.
const POCKET_LABELS = {
  misc: "General items", medicine: "Healing and medicine", pokeballs: "Catching Pokémon", machines: "Teaching moves (TMs)",
  berries: "Berries", mail: "Mail", battle: "Battle boosts", key: "Story and key items"
};

function titleCase(value = "") {
  return String(value).replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
}

function pocketLabel(pocket) {
  return POCKET_LABELS[pocket] || titleCase(pocket);
}

// Fast path: every item with its category, picture, and short effect in one GraphQL request.
async function loadFromGraphQL() {
  const data = await window.PokeApiHelper.queryGraphQL(`{
    item(order_by: {id: asc}) {
      id
      name
      itemcategory { name itempocket { name } }
      itemnames(where: {language: {name: {_eq: "en"}}}) { name }
      itemsprites { sprites(path: "default") }
      itemeffecttexts(where: {language: {name: {_eq: "en"}}}) { short_effect }
      itemattributemaps { itemattribute { name } }
    }
  }`);
  if (!data.item?.length) throw new Error("The GraphQL service returned no items.");
  return data.item.map(item => ({
    id: item.id,
    name: item.name,
    label: item.itemnames?.[0]?.name || titleCase(item.name),
    category: item.itemcategory?.name || "other",
    pocket: item.itemcategory?.itempocket?.name || "misc",
    sprite: item.itemsprites?.[0]?.sprites || "",
    effect: (item.itemeffecttexts?.[0]?.short_effect || "").replace(/\[([^\]]*)\]\{[^:}]+:([^}]+)\}/g, (match, label, name) => label || titleCase(name)),
    attributes: (item.itemattributemaps || []).map(entry => entry.itemattribute.name)
  }));
}

// Backup path using the REST API: walks pockets, categories, and attributes instead of every item.
async function loadFromREST() {
  const get = url => window.PokeApiHelper.fetchJSON(url);
  const many = (list, callback) => window.PokeApiHelper.mapWithConcurrency(list, 8, callback);
  const [pocketList, attributeList] = await Promise.all([get(`${API_URL}/item-pocket`), get(`${API_URL}/item-attribute`)]);
  const pockets = await many(pocketList.results, entry => get(entry.url));
  const links = pockets.flatMap(pocket => pocket.categories.map(category => ({ pocket: pocket.name, url: category.url })));
  const items = new Map();
  await many(links, async link => {
    const category = await get(link.url);
    category.items.forEach(entry => {
      const id = Number(entry.url.split("/").filter(Boolean).pop());
      items.set(entry.name, { id, name: entry.name, label: titleCase(entry.name), category: category.name, pocket: link.pocket, sprite: `${SPRITE_URL}/${entry.name}.png`, effect: "", attributes: [] });
    });
  });
  await many(attributeList.results, async entry => {
    const attribute = await get(entry.url);
    attribute.items.forEach(item => items.get(item.name)?.attributes.push(attribute.name));
  });
  return [...items.values()].sort((a, b) => a.id - b.id);
}

// Reuses the saved list for a day, so later visits make no requests.
function loadCatalog() {
  return window.PokeApiHelper.loadWithCache(CACHE_KEY, async () => {
    try {
      return await loadFromGraphQL();
    } catch (error) {
      console.warn("Falling back to the PokéAPI REST item lookup:", error);
      return loadFromREST();
    }
  });
}

function fillSelect(select, firstLabel, values, label = titleCase) {
  select.innerHTML = `<option value="">${firstLabel}</option>${values.map(value => `<option value="${escapeHTML(value)}">${escapeHTML(label(value))}</option>`).join("")}`;
}

// Offers only the uses that exist inside the chosen pocket.
function fillCategories() {
  const chosen = categoryFilter.value;
  const pool = allItems.filter(item => !pocketFilter.value || item.pocket === pocketFilter.value);
  const categories = [...new Set(pool.map(item => item.category))].sort();
  fillSelect(categoryFilter, "All uses", categories);
  if (categories.includes(chosen)) categoryFilter.value = chosen;
}

// Keeps the search, filters, and page in the address so the view can be restored.
function updateUrl() {
  const url = new URL(window.location.href);
  const values = { q: searchInput.value.trim(), pocket: pocketFilter.value, use: categoryFilter.value, can: attributeFilter.value,
    sort: sortFilter.value === "id-asc" ? "" : sortFilter.value, page: currentPage > 1 ? String(currentPage) : "" };
  Object.entries(values).forEach(([key, value]) => value ? url.searchParams.set(key, value) : url.searchParams.delete(key));
  window.history.replaceState(null, "", url.href);
}

function createCard(item) {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "itemExplorer";
  const detailsUrl = `item-details.html?item=${encodeURIComponent(item.name)}&return=${encodeURIComponent(returnUrl.href)}`;
  return `
    <article class="pokemon-card item-card">
      <span class="card-number">#${String(item.id).padStart(4, "0")}</span>
      <div class="card-art">
        <img src="${escapeHTML(item.sprite || "assets/img/pokeball.svg")}" alt="" loading="lazy" class="${item.sprite ? "item-sprite" : "item-placeholder"}"
          onerror="this.onerror=null;this.className='item-placeholder';this.src='assets/img/pokeball.svg'">
      </div>
      <h3 class="card-name">${escapeHTML(item.label)}</h3>
      <p class="item-effect-preview">${escapeHTML(item.effect || pocketLabel(item.pocket))}</p>
      <a class="details-button" href="${escapeHTML(detailsUrl)}" aria-label="View ${escapeHTML(item.label)} details">View details <span aria-hidden="true">→</span></a>
    </article>`;
}

function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);
  updateUrl();
  const start = (currentPage - 1) * PAGE_SIZE;
  grid.innerHTML = filteredItems.slice(start, start + PAGE_SIZE).map(createCard).join("");
  resultCount.textContent = filteredItems.length.toLocaleString();
  pageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages;
  statusMessage.textContent = filteredItems.length ? "" : "No items found. Try another search or filter.";
  statusMessage.classList.toggle("hidden", filteredItems.length > 0);
}

function applyFilters() {
  const query = searchInput.value.trim().toLowerCase();
  filteredItems = allItems.filter(item =>
    (!query || item.label.toLowerCase().includes(query) || item.name.includes(query.replace(/\s+/g, "-")) || String(item.id) === query.replace(/^#/, ""))
    && (!pocketFilter.value || item.pocket === pocketFilter.value)
    && (!categoryFilter.value || item.category === categoryFilter.value)
    && (!attributeFilter.value || item.attributes.includes(attributeFilter.value)));
  const sort = sortFilter.value;
  filteredItems.sort((a, b) => sort === "name-asc" ? a.label.localeCompare(b.label)
    : sort === "name-desc" ? b.label.localeCompare(a.label)
    : sort === "id-desc" ? b.id - a.id : a.id - b.id);
  renderPage();
}

function resetAndApply() {
  currentPage = 1;
  applyFilters();
}

searchInput.addEventListener("input", resetAndApply);
pocketFilter.addEventListener("change", () => { fillCategories(); resetAndApply(); });
[categoryFilter, attributeFilter, sortFilter].forEach(select => select.addEventListener("change", resetAndApply));
[[prevButton, -1], [nextButton, 1]].forEach(([button, step]) => button.addEventListener("click", () => {
  currentPage += step;
  renderPage();
  document.getElementById("itemExplorer").scrollIntoView({ behavior: "smooth" });
}));
// Pressing "/" jumps to the search box, as on the home page.
document.addEventListener("keydown", event => {
  if (event.key === "/" && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) {
    event.preventDefault();
    searchInput.focus();
  }
});

async function initializeItems() {
  try {
    allItems = await loadCatalog();
    fillSelect(pocketFilter, "All pockets", [...new Set(allItems.map(item => item.pocket))], pocketLabel);
    fillSelect(attributeFilter, "Anything", [...new Set(allItems.flatMap(item => item.attributes))].sort());
    const params = new URLSearchParams(window.location.search);
    searchInput.value = params.get("q") || "";
    pocketFilter.value = params.get("pocket") || "";
    fillCategories();
    categoryFilter.value = params.get("use") || "";
    attributeFilter.value = params.get("can") || "";
    sortFilter.value = params.get("sort") || "id-asc";
    // A value from an old or edited address that matches no option falls back to the first one.
    [pocketFilter, categoryFilter, attributeFilter, sortFilter].forEach(select => { if (select.selectedIndex < 0) select.selectedIndex = 0; });
    currentPage = Number.parseInt(params.get("page"), 10) || 1;
    [searchInput, pocketFilter, categoryFilter, attributeFilter, sortFilter].forEach(control => { control.disabled = false; });
    applyFilters();
  } catch (error) {
    resultCount.textContent = "—";
    statusMessage.textContent = "Could not load items from PokéAPI. Refresh the page to try again.";
    console.error(error);
  } finally {
    window.PokeApiHelper.signalPageReady();
  }
}

initializeItems();
