// Stores the PokéAPI root URL used by home-page REST fallback requests.
const API_URL = "https://pokeapi.co/api/v2";
// Sets how many Pokémon cards are displayed on each page.
const PAGE_SIZE = 24;
// Defines the canonical base-stat order used when hydrating compact cached records.
const STAT_NAMES = ["hp", "attack", "defense", "special-attack", "special-defense", "speed"];
// Stores the full list of Pokémon entries, including cached types, base stats, and card artwork when available.
let allPokemon = [];
// Stores the currently displayed Pokémon after filtering and sorting.
let filteredPokemon = [];
// Stores the current page number.
let currentPage = 1;
// Stores the currently selected type filter.
let selectedType = "";
// Caches detailed REST Pokémon responses to avoid requesting the same Pokémon repeatedly in fallback mode.
const pokemonCache = new Map();
// Stores the shared task that loads base stats for the complete Pokédex only once in REST fallback mode.
let baseStatsLoadingPromise = null;
// Tracks whether the full card and base-stat dataset was loaded in bulk.
let catalogHasFullCardData = false;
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

// Builds a details link that remembers this exact listing URL and result section.
function createDetailsUrl(pokemonId) {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "pokemonExplorer";
  const detailsUrl = new URL("details.html", window.location.href);
  detailsUrl.searchParams.set("id", pokemonId);
  detailsUrl.searchParams.set("return", returnUrl.href);
  return detailsUrl.href;
}

// Retrieves JSON data from an API URL using the shared retryable fetcher when available.
async function fetchJSON(url) {
  if (window.PokeApiHelper) return window.PokeApiHelper.fetchJSON(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`API request failed (${response.status})`);
  return response.json();
}

// Converts a Pokémon name into a readable title.
function titleCase(value) {
  return value.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

// Creates a type badge using the matching CSS type color.
function typeBadge(typeName) {
  return `<span class="type-badge type-${typeName}">${typeName}</span>`;
}

// Gets a Pokémon's best available official artwork or a fallback sprite.
function getArtwork(pokemon) {
  return (
    pokemon.artwork ||
    pokemon.front ||
    pokemon.sprites?.other?.["official-artwork"]?.front_default ||
    pokemon.sprites?.front_default ||
    ""
  );
}

// Populates the type dropdown from an array of PokéAPI type slugs.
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

// Checks whether a Pokémon matches the current name or Pokédex number query.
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
  if (!window.PokeApiHelper) throw new Error("PokeApiHelper is unavailable.");

  const compactCatalog = await window.PokeApiHelper.loadWithCache("home_catalog_v1", async () => {
    const data = await window.PokeApiHelper.queryGraphQL(`{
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

// Loads the available Pokémon types into the type dropdown via REST (fallback).
async function loadTypes() {
  const data = await fetchJSON(`${API_URL}/type`);
  populateTypeFilter(data.results.map(type => type.name));
}

// Loads the Pokémon name index via REST (fallback).
async function loadPokemonIndex() {
  const data = await fetchJSON(`${API_URL}/pokemon?limit=2000&offset=0`);
  allPokemon = data.results.map(item => ({
    name: item.name,
    url: item.url,
    id: Number(item.url.split("/").filter(Boolean).pop())
  }));
  catalogHasFullCardData = false;
  resultCount.textContent = allPokemon.length.toLocaleString();
}

// Returns the detailed Pokémon record, using the local cache when possible (REST fallback).
async function getPokemon(item) {
  if (item.cardReady) return item;
  if (pokemonCache.has(item.url)) return pokemonCache.get(item.url);
  const pokemon = await fetchJSON(item.url);
  pokemonCache.set(item.url, pokemon);
  return pokemon;
}

// Displays a loading, empty, or error message.
function showStatus(message, visible = true) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !visible);
}

// Builds a single Pokémon card using either compact GraphQL data or a full REST record.
function createPokemonCard(pokemon) {
  const image = getArtwork(pokemon);
  const typeNames = (pokemon.types || []).map(entry =>
    typeof entry === "string" ? entry : entry.type.name
  );
  const types = typeNames.map(typeBadge).join("");

  return `
    <article class="pokemon-card">
      <span class="card-number">#${String(pokemon.id).padStart(4, "0")}</span>
      <div class="card-art">
        <img
          src="${image}"
          alt="${pokemon.name}"
          loading="lazy"
        >
      </div>
      <h3 class="card-name">${titleCase(pokemon.name)}</h3>
      <div class="type-list">${types}</div>
      <a
        class="details-button"
        href="${createDetailsUrl(pokemon.id)}"
        aria-label="View ${pokemon.name} details"
      >
        View details <span aria-hidden="true">→</span>
      </a>
    </article>
  `;
}

// Loads base stats for every Pokémon when REST fallback mode is active.
async function ensureBaseStatsLoaded() {
  if (allPokemon.every(pokemon => pokemon.baseStats)) return;
  if (baseStatsLoadingPromise) return baseStatsLoadingPromise;

  baseStatsLoadingPromise = (async () => {
    const queue = allPokemon.filter(pokemon => !pokemon.baseStats);
    let completed = 0;
    let failedRequests = 0;

    const loadSingleStats = async item => {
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
        showStatus(`Loading base stats: ${completed.toLocaleString()} of ${queue.length.toLocaleString()} Pokémon...`);
      }
    };

    if (window.PokeApiHelper) {
      await window.PokeApiHelper.mapWithConcurrency(queue, 20, loadSingleStats);
    } else {
      let cursor = 0;
      const worker = async () => {
        while (cursor < queue.length) await loadSingleStats(queue[cursor++]);
      };
      await Promise.all(Array.from({ length: 16 }, () => worker()));
    }

    if (failedRequests) {
      throw new Error(`Could not load base stats for ${failedRequests} Pokémon.`);
    }
  })();

  return baseStatsLoadingPromise;
}

// Sorts the current result set using the selected sorting option.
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

  // Renders immediately with zero extra network calls when card data is already cached.
  if (pageItems.every(item => item.cardReady)) {
    pokemonGrid.innerHTML = pageItems.map(createPokemonCard).join("");
    showStatus("", false);
    return;
  }

  pokemonGrid.innerHTML = "";
  showStatus("Loading Pokémon...", true);
  try {
    const records = await Promise.all(pageItems.map(getPokemon));
    pokemonGrid.innerHTML = records.map(createPokemonCard).join("");
    showStatus("", false);
  } catch (error) {
    showStatus("Unable to load Pokémon. Please check your connection and try again.");
    console.error(error);
  }
}

// Filters the full Pokémon index using the search input.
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

  showStatus("Filtering Pokémon by type...");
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
  }
}

// Updates the search results while respecting the selected type.
function handleSearch() {
  if (selectedType) applyTypeFilter();
  else applySearch();
}

// Loads the next page when the next button is clicked.
nextButton.addEventListener("click", () => {
  currentPage += 1;
  renderPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

// Loads the previous page when the previous button is clicked.
prevButton.addEventListener("click", () => {
  currentPage -= 1;
  renderPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

// Applies the search whenever the user changes the search text.
searchInput.addEventListener("input", handleSearch);
// Applies the selected type filter when the dropdown changes.
typeFilter.addEventListener("change", applyTypeFilter);

// Reorders the current results when the sorting option changes.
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

// Supports the slash keyboard shortcut to focus the search box.
document.addEventListener("keydown", event => {
  if (event.key === "/" && document.activeElement.tagName !== "INPUT") {
    event.preventDefault();
    searchInput.focus();
  }
});

// Starts loading the Pokémon catalog and restores any shared listing filters when the page opens.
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
    // Lets the shared loading screen clear after the listing is ready or its error is shown.
    if (window.PokeApiHelper) window.PokeApiHelper.signalPageReady();
    else window.dispatchEvent(new Event("page-data-ready"));
  }
}

// Initializes the home page.
initializeApp();
