// Powers the main Pokédex explorer with GraphQL caching, REST fallback, filtering, and sorting.
const API_URL = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 24;
const STAT_NAMES = ["hp", "attack", "defense", "special-attack", "special-defense", "speed"];
const { titleCase, escapeHTML, resourceId, debounce, fetchJSON, mapWithConcurrency, loadWithCache, queryGraphQL, signalPageReady } = window.PokeApiHelper;

let allPokemon = [];
let filteredPokemon = [];
let currentPage = 1;
let selectedType = "";
let baseStatsLoadingPromise = null;
let catalogHasFullCardData = false;
const pokemonCache = new Map();

const pokemonGrid = document.getElementById("pokemonGrid");
const statusMessage = document.getElementById("statusMessage");
const searchInput = document.getElementById("searchInput");
const typeFilter = document.getElementById("typeFilter");
const sortFilter = document.getElementById("sortFilter");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

// Saves the current listing filters and page in the URL so the view can be shared or restored.
function updateListingUrl() {
  const url = new URL(window.location.href);
  const query = searchInput.value.trim();
  if (query) url.searchParams.set("q", query);
  else url.searchParams.delete("q");
  if (typeFilter.value) url.searchParams.set("type", typeFilter.value);
  else url.searchParams.delete("type");
  if (sortFilter.value && sortFilter.value !== "id-asc") url.searchParams.set("sort", sortFilter.value);
  else url.searchParams.delete("sort");
  if (currentPage > 1) url.searchParams.set("page", String(currentPage));
  else url.searchParams.delete("page");
  window.history.replaceState(null, "", url.href);
}

// Computes the encoded return URL once per render rather than per card.
function getReturnParam() {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "pokemonExplorer";
  return encodeURIComponent(returnUrl.href);
}

function typeBadge(typeName) {
  const safeType = escapeHTML(typeName);
  return `<span class="type-badge type-${safeType}">${safeType}</span>`;
}

function getArtwork(pokemon) {
  return (
    pokemon.artwork ||
    pokemon.front ||
    pokemon.sprites?.other?.["official-artwork"]?.front_default ||
    pokemon.sprites?.front_default ||
    ""
  );
}

function populateTypeFilter(typeNames) {
  typeFilter.length = 1;
  typeNames
    .filter(name => !["unknown", "shadow"].includes(name))
    .forEach(name => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = titleCase(name);
      typeFilter.appendChild(option);
    });
}

function matchesSearch(pokemon, rawQuery) {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;
  return pokemon.name.includes(query) || String(pokemon.id) === query.replace(/^#/, "");
}

// Expands a compact cached catalog row into the structure used by filtering, sorting, and cards.
function hydrateCatalogEntry(entry) {
  const [id, name, types, statValues, artwork, front] = entry;
  const baseStats = {};
  STAT_NAMES.forEach((statName, index) => {
    baseStats[statName] = statValues[index] ?? 0;
  });
  return {
    id,
    name,
    url: `${API_URL}/pokemon/${id}/`,
    types,
    baseStats,
    artwork: artwork || "",
    front: front || "",
    cardReady: true
  };
}

// Loads all Pokémon, types, base stats, and card artwork in one cached GraphQL request.
async function loadCatalogFromGraphQL() {
  const compactCatalog = await loadWithCache("home_catalog_v1", async () => {
    const data = await queryGraphQL(`{
      pokemon(order_by: {id: asc}) {
        id
        name
        pokemontypes(order_by: {slot: asc}) { type { name } }
        pokemonstats { base_stat stat { name } }
        pokemonsprites {
          artwork: sprites(path: "other.official-artwork.front_default")
          front: sprites(path: "front_default")
        }
      }
      type(order_by: {id: asc}) { name }
    }`);

    const types = (data.type || []).map(entry => entry.name);
    const pokemon = (data.pokemon || []).map(item => {
      const statsByName = Object.fromEntries(
        (item.pokemonstats || []).map(stat => [stat.stat.name, stat.base_stat])
      );
      const statValues = STAT_NAMES.map(statName => statsByName[statName] ?? 0);
      const spriteRow = item.pokemonsprites?.[0] || {};
      return [
        item.id,
        item.name,
        (item.pokemontypes || []).map(entry => entry.type.name),
        statValues,
        spriteRow.artwork || "",
        spriteRow.front || ""
      ];
    });

    return { types, pokemon };
  });

  populateTypeFilter(compactCatalog.types);
  allPokemon = compactCatalog.pokemon.map(hydrateCatalogEntry);
  catalogHasFullCardData = true;
  resultCount.textContent = allPokemon.length.toLocaleString();
}

async function loadTypes() {
  const data = await fetchJSON(`${API_URL}/type`);
  populateTypeFilter(data.results.map(type => type.name));
}

async function loadPokemonIndex() {
  const data = await fetchJSON(`${API_URL}/pokemon?limit=2000&offset=0`);
  allPokemon = data.results.map(item => ({
    name: item.name,
    url: item.url,
    id: resourceId(item.url)
  }));
  catalogHasFullCardData = false;
  resultCount.textContent = allPokemon.length.toLocaleString();
}

async function getPokemon(item) {
  if (item.cardReady) return item;
  if (pokemonCache.has(item.url)) return pokemonCache.get(item.url);
  const pokemon = await fetchJSON(item.url);
  pokemonCache.set(item.url, pokemon);
  return pokemon;
}

function showStatus(message, visible = true) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !visible);
}

function createPokemonCard(pokemon, returnParam) {
  const image = escapeHTML(getArtwork(pokemon));
  const typeNames = (pokemon.types || []).map(entry =>
    typeof entry === "string" ? entry : entry.type.name
  );
  const safeName = escapeHTML(pokemon.name);
  const detailsHref = `details.html?id=${encodeURIComponent(pokemon.id)}&return=${returnParam}`;

  return `
    <article class="pokemon-card">
      <span class="card-number">#${String(pokemon.id).padStart(4, "0")}</span>
      <div class="card-art">
        <img src="${image}" alt="${safeName}" loading="lazy" decoding="async">
      </div>
      <h3 class="card-name">${escapeHTML(titleCase(pokemon.name))}</h3>
      <div class="type-list">${typeNames.map(typeBadge).join("")}</div>
      <a class="details-button" href="${detailsHref}" aria-label="View ${safeName} details">
        View details <span aria-hidden="true">→</span>
      </a>
    </article>`;
}

// Loads base stats for every Pokémon when REST fallback mode is active.
async function ensureBaseStatsLoaded() {
  if (allPokemon.every(pokemon => pokemon.baseStats)) return;
  if (baseStatsLoadingPromise) return baseStatsLoadingPromise;

  baseStatsLoadingPromise = (async () => {
    const queue = allPokemon.filter(pokemon => !pokemon.baseStats);
    let completed = 0;
    let failedRequests = 0;

    window.showPageLoader?.("Preparing base-stat rankings...");
    try {
      await mapWithConcurrency(queue, 20, async item => {
        try {
          const pokemon = await getPokemon(item);
          item.baseStats = Object.fromEntries(pokemon.stats.map(stat => [stat.stat.name, stat.base_stat]));
          item.types = item.types || pokemon.types.map(entry => entry.type.name);
          item.artwork = item.artwork || pokemon.sprites.other?.["official-artwork"]?.front_default || "";
          item.front = item.front || pokemon.sprites.front_default || "";
          item.cardReady = true;
        } catch (error) {
          failedRequests += 1;
        }
        completed += 1;
        if (completed % 25 === 0 || completed === queue.length) {
          const progress = `Loading base stats: ${completed.toLocaleString()} of ${queue.length.toLocaleString()} Pokémon...`;
          showStatus(progress);
          window.showPageLoader?.(progress);
        }
      });
    } finally {
      window.hidePageLoader?.();
    }

    if (failedRequests) {
      throw new Error(`Could not load base stats for ${failedRequests} Pokémon.`);
    }
  })();

  return baseStatsLoadingPromise;
}

function sortResults() {
  const sort = sortFilter.value;
  const statMatch = sort.match(/^stat-(.+)-(asc|desc)$/);

  if (statMatch) {
    const statName = statMatch[1];
    const direction = statMatch[2] === "desc" ? -1 : 1;
    filteredPokemon.sort((a, b) => {
      const aStat = a.baseStats?.[statName] ?? 0;
      const bStat = b.baseStats?.[statName] ?? 0;
      return (aStat - bStat) * direction || a.id - b.id;
    });
    return;
  }

  filteredPokemon.sort((a, b) => {
    if (sort === "id-desc") return b.id - a.id;
    if (sort === "name-asc") return a.name.localeCompare(b.name);
    if (sort === "name-desc") return b.name.localeCompare(a.name);
    return a.id - b.id;
  });
}

// Loads and renders the Pokémon for the current page.
async function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredPokemon.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  updateListingUrl();
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredPokemon.slice(start, start + PAGE_SIZE);
  resultCount.textContent = filteredPokemon.length.toLocaleString();
  pageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages || filteredPokemon.length === 0;

  if (!pageItems.length) {
    pokemonGrid.innerHTML = "";
    showStatus("No Pokémon found. Try another search or type.");
    return;
  }

  const returnParam = getReturnParam();
  if (pageItems.every(item => item.cardReady)) {
    pokemonGrid.innerHTML = pageItems.map(item => createPokemonCard(item, returnParam)).join("");
    showStatus("", false);
    return;
  }

  pokemonGrid.innerHTML = "";
  showStatus("Loading Pokémon...", true);
  window.showPageLoader?.("Loading Pokémon...");
  try {
    const records = await Promise.all(pageItems.map(getPokemon));
    pokemonGrid.innerHTML = records.map(item => createPokemonCard(item, returnParam)).join("");
    showStatus("", false);
  } catch (error) {
    showStatus("Unable to load Pokémon. Please check your connection and try again.");
    console.error(error);
  } finally {
    window.hidePageLoader?.();
  }
}

function applySearch({ preservePage = false, writeUrl = true } = {}) {
  const query = searchInput.value;
  filteredPokemon = allPokemon.filter(pokemon => matchesSearch(pokemon, query));
  if (!preservePage) currentPage = 1;
  sortResults();
  if (writeUrl) updateListingUrl();
  return renderPage();
}

// Filters Pokémon by type instantly when cached types exist, or via the REST type endpoint.
async function applyTypeFilter({ preservePage = false, writeUrl = true } = {}) {
  selectedType = typeFilter.value;
  if (!preservePage) currentPage = 1;
  if (writeUrl) updateListingUrl();
  if (!selectedType) {
    await applySearch({ preservePage, writeUrl });
    return;
  }

  if (catalogHasFullCardData) {
    const query = searchInput.value;
    filteredPokemon = allPokemon.filter(
      pokemon => pokemon.types.includes(selectedType) && matchesSearch(pokemon, query)
    );
    sortResults();
    await renderPage();
    return;
  }

  const loadingText = `Filtering ${titleCase(selectedType)}-type Pokémon...`;
  showStatus(loadingText);
  window.showPageLoader?.(loadingText);
  pokemonGrid.innerHTML = "";
  try {
    const data = await fetchJSON(`${API_URL}/type/${selectedType}`);
    const names = new Set(data.pokemon.map(entry => entry.pokemon.name));
    filteredPokemon = allPokemon.filter(
      pokemon => names.has(pokemon.name) && matchesSearch(pokemon, searchInput.value)
    );
    if (!preservePage) currentPage = 1;
    sortResults();
    await renderPage();
  } catch (error) {
    showStatus("Unable to filter Pokémon. Please try again.");
    console.error(error);
  } finally {
    window.hidePageLoader?.();
  }
}

const handleSearch = debounce(() => {
  if (selectedType) applyTypeFilter();
  else applySearch();
});

nextButton.addEventListener("click", () => {
  currentPage += 1;
  renderPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

prevButton.addEventListener("click", () => {
  currentPage -= 1;
  renderPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

searchInput.addEventListener("input", handleSearch);
typeFilter.addEventListener("change", applyTypeFilter);

sortFilter.addEventListener("change", async () => {
  const isStatSort = sortFilter.value.startsWith("stat-");
  if (isStatSort && !allPokemon.every(pokemon => pokemon.baseStats)) {
    showStatus("Preparing base-stat rankings...");
    try {
      await ensureBaseStatsLoaded();
    } catch (error) {
      baseStatsLoadingPromise = null;
      sortFilter.value = "id-asc";
      showStatus("Could not load all base stats. Please try selecting the stat sort again.");
      console.error(error);
      return;
    }
  }

  sortResults();
  currentPage = 1;
  renderPage();
});

document.addEventListener("keydown", event => {
  if (event.key === "/" && document.activeElement.tagName !== "INPUT") {
    event.preventDefault();
    searchInput.focus();
  }
});

async function initializeApp() {
  try {
    try {
      await loadCatalogFromGraphQL();
    } catch (graphqlError) {
      console.warn("Falling back to PokéAPI REST index:", graphqlError);
      await Promise.all([loadTypes(), loadPokemonIndex()]);
    }

    const params = new URLSearchParams(window.location.search);
    searchInput.value = params.get("q") || "";
    const requestedType = params.get("type") || "";
    typeFilter.value = [...typeFilter.options].some(option => option.value === requestedType) ? requestedType : "";
    selectedType = typeFilter.value;
    const requestedSort = params.get("sort") || "id-asc";
    sortFilter.value = [...sortFilter.options].some(option => option.value === requestedSort) ? requestedSort : "id-asc";
    const requestedPage = Number(params.get("page"));
    currentPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

    if (sortFilter.value.startsWith("stat-")) await ensureBaseStatsLoaded();
    if (selectedType) await applyTypeFilter({ preservePage: true, writeUrl: false });
    else {
      filteredPokemon = allPokemon.filter(pokemon => matchesSearch(pokemon, searchInput.value));
      sortResults();
      await renderPage();
    }
  } catch (error) {
    showStatus("Could not connect to PokéAPI. Refresh the page to try again.");
    console.error(error);
  } finally {
    signalPageReady();
  }
}

initializeApp();
