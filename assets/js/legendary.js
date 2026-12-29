// Loads Legendary and Mythical classifications from PokéAPI using cached GraphQL with REST fallback.
const API_URL = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 24;
const { titleCase, escapeHTML, debounce, fetchJSON, mapWithConcurrency, loadWithCache, queryGraphQL, signalPageReady } = window.PokeApiHelper;

const initialParams = new URLSearchParams(window.location.search);
const requestedPage = Number(initialParams.get("page"));
let currentPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
let specialPokemon = [];
let filteredPokemon = [];
const pokemonCache = new Map();

const specialSearch = document.getElementById("specialSearch");
const categoryFilter = document.getElementById("categoryFilter");
const categoryHeading = document.getElementById("categoryHeading");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const statusMessage = document.getElementById("statusMessage");
const pokemonGrid = document.getElementById("pokemonGrid");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

function showStatus(message, visible = true) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !visible);
}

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

function getReturnParam() {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "specialExplorer";
  return encodeURIComponent(returnUrl.href);
}

async function getPokemon(pokemon) {
  if (pokemon.cardReady) return pokemon;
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

function createPokemonCard(pokemon, record, returnParam) {
  const recordId = record.pokemonId || record.id;
  const artwork = escapeHTML(
    record.artwork ||
    record.front ||
    record.sprites?.other?.["official-artwork"]?.front_default ||
    record.sprites?.front_default ||
    ""
  );
  const typeNames = (record.types || []).map(entry =>
    typeof entry === "string" ? entry : entry.type.name
  );
  const types = typeNames.map(typeName => {
    const safeType = escapeHTML(typeName);
    return `<span class="type-badge type-${safeType}">${safeType}</span>`;
  }).join("");
  const safeName = escapeHTML(pokemon.name);
  const safeCategory = escapeHTML(pokemon.category);
  const detailsHref = `details.html?id=${encodeURIComponent(recordId)}&return=${returnParam}`;

  return `<article class="pokemon-card special-pokemon-card">
    <span class="card-number">#${String(recordId).padStart(4, "0")}</span>
    <div class="card-art"><img src="${artwork}" alt="${safeName}" loading="lazy" decoding="async"></div>
    <h3 class="card-name">${escapeHTML(titleCase(pokemon.name))}</h3>
    <span class="special-category ${safeCategory}">${safeCategory}</span>
    <div class="type-list">${types}</div>
    <a class="details-button" href="${detailsHref}" aria-label="View ${safeName} details">View details <span aria-hidden="true">→</span></a>
  </article>`;
}

function updateHeading() {
  const labels = { all: "Legendary & Mythical", legendary: "Legendary Pokémon", mythical: "Mythical Pokémon" };
  categoryHeading.textContent = labels[categoryFilter.value];
}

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

async function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredPokemon.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  updateUrl();
  const returnParam = getReturnParam();
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredPokemon.slice(start, start + PAGE_SIZE);
  resultCount.textContent = filteredPokemon.length.toLocaleString();
  pageLabel.textContent = filteredPokemon.length ? `Page ${currentPage} of ${totalPages}` : "";
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages || !filteredPokemon.length;

  if (!pageItems.length) {
    pokemonGrid.innerHTML = "";
    showStatus("No Pokémon match these filters.");
    return;
  }

  if (pageItems.every(item => item.cardReady)) {
    pokemonGrid.innerHTML = pageItems.map(pokemon => createPokemonCard(pokemon, pokemon, returnParam)).join("");
    showStatus("", false);
    return;
  }

  pokemonGrid.innerHTML = "";
  showStatus("Loading Pokémon...");
  window.showPageLoader?.("Loading Legendary & Mythical Pokémon...");
  try {
    const records = new Array(pageItems.length);
    const failures = [];
    await mapWithConcurrency(pageItems, 12, async (item, index) => {
      try {
        records[index] = await getPokemon(item);
      } catch (error) {
        failures.push(item.name);
        console.error(`Could not load ${item.name}:`, error);
      }
    });

    pokemonGrid.innerHTML = pageItems
      .map((pokemon, index) => records[index] ? createPokemonCard(pokemon, records[index], returnParam) : "")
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
  } finally {
    window.hidePageLoader?.();
  }
}

// Loads all Legendary and Mythical species with types and artwork in one cached GraphQL query.
async function loadSpecialPokemonFromGraphQL() {
  return loadWithCache("legendary_v1", async () => {
    const data = await queryGraphQL(`{
      pokemonspecies(
        where: {_or: [{is_legendary: {_eq: true}}, {is_mythical: {_eq: true}}]}
        order_by: {id: asc}
      ) {
        id
        name
        is_legendary
        is_mythical
        pokemons(where: {is_default: {_eq: true}}) {
          id
          name
          pokemontypes(order_by: {slot: asc}) { type { name } }
          pokemonsprites {
            artwork: sprites(path: "other.official-artwork.front_default")
            front: sprites(path: "front_default")
          }
        }
      }
    }`);

    return (data.pokemonspecies || []).map(species => {
      const defaultPokemon = species.pokemons?.[0];
      const spriteRow = defaultPokemon?.pokemonsprites?.[0] || {};
      return {
        name: species.name,
        id: species.id,
        pokemonId: defaultPokemon?.id || species.id,
        pokemonName: defaultPokemon?.name || species.name,
        category: species.is_mythical ? "mythical" : "legendary",
        types: (defaultPokemon?.pokemontypes || []).map(entry => entry.type.name),
        artwork: spriteRow.artwork || "",
        front: spriteRow.front || "",
        cardReady: Boolean(defaultPokemon)
      };
    });
  });
}

// Fallback REST loader when GraphQL cannot be reached.
async function loadSpecialPokemonFromREST() {
  const index = await fetchJSON(`${API_URL}/pokemon-species?limit=2000&offset=0`);
  const speciesIndex = index.results;
  const candidates = [];
  let completed = 0;

  await mapWithConcurrency(speciesIndex, 16, async item => {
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
      window.showPageLoader?.(progress);
    }
  });

  return candidates.sort((a, b) => a.id - b.id);
}

async function initializePage() {
  try {
    try {
      specialPokemon = await loadSpecialPokemonFromGraphQL();
    } catch (graphqlError) {
      console.warn("Falling back to PokéAPI REST species lookup:", graphqlError);
      specialPokemon = await loadSpecialPokemonFromREST();
    }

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
    signalPageReady();
  }
}

specialSearch.addEventListener("input", debounce(() => applyFilters()));
categoryFilter.addEventListener("change", () => applyFilters());
nextButton.addEventListener("click", () => { currentPage += 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });
prevButton.addEventListener("click", () => { currentPage -= 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });

initializePage();
