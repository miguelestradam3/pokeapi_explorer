// Loads Legendary and Mythical classifications from PokéAPI species records.
const API_URL = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 24;
const initialParams = new URLSearchParams(window.location.search);
const requestedPage = Number(initialParams.get("page"));
let currentPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
let specialPokemon = [];
let filteredPokemon = [];
const pokemonCache = new Map();

// Gets the search, category, and result elements from the page.
const specialSearch = document.getElementById("specialSearch");
const categoryFilter = document.getElementById("categoryFilter");
const categoryHeading = document.getElementById("categoryHeading");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const statusMessage = document.getElementById("statusMessage");
const pokemonGrid = document.getElementById("pokemonGrid");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

// Retries transient network, rate-limit, and server failures from PokéAPI.
async function fetchJSON(url) {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
      const error = new Error(`PokéAPI request failed (${response.status})`);
      if (response.status !== 429 && response.status < 500) throw error;
      if (attempt === maxAttempts) throw error;
    } catch (error) {
      if (attempt === maxAttempts || (error.message.startsWith("PokéAPI request failed") && !/\((429|5\d\d)\)$/.test(error.message))) {
        throw error;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 400 * 2 ** (attempt - 1)));
  }
}

// Formats API slugs into readable labels.
function titleCase(value) {
  return value.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

// Displays loading, empty, and error messages accessibly.
function showStatus(message, visible = true) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !visible);
}

// Saves search, category, and pagination state in the URL.
function updateUrl() {
  const url = new URL(window.location.href);
  if (specialSearch.value.trim()) url.searchParams.set("q", specialSearch.value.trim());
  else url.searchParams.delete("q");
  if (categoryFilter.value !== "all") url.searchParams.set("category", categoryFilter.value);
  else url.searchParams.delete("category");
  if (currentPage > 1) url.searchParams.set("page", String(currentPage));
  else url.searchParams.delete("page");
  window.history.replaceState(null, "", url.href);
}

// Builds a details URL that returns to this category, query, and page.
function createDetailsUrl(pokemonId) {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "specialExplorer";
  const detailsUrl = new URL("details.html", window.location.href);
  detailsUrl.searchParams.set("id", pokemonId);
  detailsUrl.searchParams.set("return", returnUrl.href);
  return detailsUrl.href;
}

// Loads one Pokémon record with a cache for the visible result pages.
async function getPokemon(pokemon) {
  const pokemonName = pokemon.pokemonName || pokemon.name;
  if (!pokemonCache.has(pokemonName)) {
    const request = fetchJSON(`${API_URL}/pokemon/${encodeURIComponent(pokemonName)}`).catch(error => {
      pokemonCache.delete(pokemonName);
      throw error;
    });
    pokemonCache.set(pokemonName, request);
  }
  return pokemonCache.get(pokemonName);
}

// Creates a card with the Pokémon's category, types, and artwork.
function createPokemonCard(pokemon, record) {
  const artwork = record.sprites.other?.["official-artwork"]?.front_default || record.sprites.front_default || "";
  const types = record.types.map(entry => `<span class="type-badge type-${entry.type.name}">${entry.type.name}</span>`).join("");
  return `<article class="pokemon-card special-pokemon-card">
    <span class="card-number">#${String(record.id).padStart(4, "0")}</span>
    <div class="card-art"><img src="${artwork}" alt="${pokemon.name}" loading="lazy"></div>
    <h3 class="card-name">${titleCase(pokemon.name)}</h3>
    <span class="special-category ${pokemon.category}">${pokemon.category}</span>
    <div class="type-list">${types}</div>
    <a class="details-button" href="${createDetailsUrl(record.id)}" aria-label="View ${pokemon.name} details">View details <span aria-hidden="true">→</span></a>
  </article>`;
}

// Updates the category heading to match the active category filter.
function updateHeading() {
  const labels = { all: "Legendary & Mythical", legendary: "Legendary Pokémon", mythical: "Mythical Pokémon" };
  categoryHeading.textContent = labels[categoryFilter.value];
}

// Filters all identified species by category and optional name or number query.
async function applyFilters({ restorePage = false } = {}) {
  const query = specialSearch.value.trim().toLowerCase().replace(/^#/, "");
  filteredPokemon = specialPokemon.filter(pokemon => {
    const matchesCategory = categoryFilter.value === "all" || pokemon.category === categoryFilter.value;
    const matchesQuery = pokemon.name.includes(query) || String(pokemon.id) === query;
    return matchesCategory && matchesQuery;
  });
  if (!restorePage) currentPage = 1;
  updateHeading();
  await renderPage();
}

// Renders the current result page and retrieves details for its Pokémon cards.
async function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredPokemon.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  updateUrl();
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredPokemon.slice(start, start + PAGE_SIZE);
  resultCount.textContent = filteredPokemon.length.toLocaleString();
  pageLabel.textContent = filteredPokemon.length ? `Page ${currentPage} of ${totalPages}` : "";
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages || !filteredPokemon.length;
  pokemonGrid.innerHTML = "";
  if (!pageItems.length) {
    showStatus("No Pokémon match these filters.");
    return;
  }
  showStatus("Loading Pokémon...");
  try {
    const records = new Array(pageItems.length);
    const failures = [];
    let cursor = 0;
    const worker = async () => {
      while (cursor < pageItems.length) {
        const index = cursor++;
        try {
          records[index] = await getPokemon(pageItems[index]);
        } catch (error) {
          failures.push(pageItems[index].name);
          console.error(`Could not load ${pageItems[index].name}:`, error);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, pageItems.length) }, worker));
    pokemonGrid.innerHTML = pageItems
      .filter((pokemon, index) => records[index])
      .map(pokemon => createPokemonCard(pokemon, records[pageItems.indexOf(pokemon)]))
      .join("");
    if (failures.length === pageItems.length) {
      showStatus("PokéAPI did not return Pokémon details. Check your connection and reload the page.");
    } else if (failures.length) {
      showStatus(`Loaded ${pageItems.length - failures.length} Pokémon. ${failures.length} could not be loaded; try reloading.`);
    } else {
      showStatus("", false);
    }
  } catch (error) {
    showStatus("Unable to load Pokémon. Check your connection and try again.");
    console.error(error);
  }
}

// Loads the species index, checks the classification flags, and restores URL state.
async function initializePage() {
  try {
    const index = await fetchJSON(`${API_URL}/pokemon-species?limit=2000&offset=0`);
    const speciesIndex = index.results;
    const candidates = [];
    let cursor = 0;
    let completed = 0;
    const worker = async () => {
      while (cursor < speciesIndex.length) {
        const item = speciesIndex[cursor++];
        const species = await fetchJSON(item.url);
        if (species.is_legendary || species.is_mythical) {
          candidates.push({
            name: species.name,
            id: species.id,
          pokemonName: species.varieties?.find(variety => variety.is_default)?.pokemon?.name || species.name,
            category: species.is_mythical ? "mythical" : "legendary"
          });
        }
        completed += 1;
        if (completed % 50 === 0 || completed === speciesIndex.length) {
          const progress = `Checking species: ${completed.toLocaleString()} of ${speciesIndex.length.toLocaleString()}...`;
          showStatus(progress);
          window.showPageLoader(progress);
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    specialPokemon = candidates.sort((a, b) => a.id - b.id);
    const requestedCategory = initialParams.get("category") || "all";
    categoryFilter.value = ["all", "legendary", "mythical"].includes(requestedCategory) ? requestedCategory : "all";
    specialSearch.value = initialParams.get("q") || "";
    specialSearch.disabled = false;
    categoryFilter.disabled = false;
    await applyFilters({ restorePage: true });
  } catch (error) {
    showStatus("Could not load Legendary and Mythical Pokémon. Refresh the page to try again.");
    console.error(error);
  } finally {
    // Clears the shared loading screen after the initial category results are ready.
    window.dispatchEvent(new Event("page-data-ready"));
  }
}

// Applies search text and category changes to the current results.
specialSearch.addEventListener("input", () => applyFilters());
categoryFilter.addEventListener("change", () => applyFilters());
// Moves to the next result page.
nextButton.addEventListener("click", () => { currentPage += 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });
// Returns to the previous result page.
prevButton.addEventListener("click", () => { currentPage -= 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });

// Starts loading the special Pokémon categories.
initializePage();
