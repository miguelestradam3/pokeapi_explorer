// Uses PokéAPI GraphQL and caching for fast game-version and region Pokémon lookups, with REST fallback.
const API_URL = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 24;
const DEFAULT_GAME_VERSION = "red";
const DEFAULT_REGION = "kanto";

const pokemonCache = new Map();
let pokemonIndex = [];
let allVersions = [];
let allRegions = [];
const versionRegionsMap = new Map();
let gamePokemon = [];
let filteredPokemon = [];

const initialGameParams = new URLSearchParams(window.location.search);
const initialGamePage = Number(initialGameParams.get("page"));
let currentPage = Number.isInteger(initialGamePage) && initialGamePage > 0 ? initialGamePage : 1;
let loadSequence = 0;
const gameSelect = document.getElementById("gameSelect");
const regionSelect = document.getElementById("regionSelect");
const gameSearch = document.getElementById("gameSearch");
const gameTitle = document.getElementById("gameTitle");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const statusMessage = document.getElementById("statusMessage");
const pokemonGrid = document.getElementById("pokemonGrid");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

// Stores the chosen game version, region, search text, and page in the shareable URL.
function updateGameUrl() {
  const url = new URL(window.location.href);
  if (gameSelect.value) url.searchParams.set("version", gameSelect.value);
  else url.searchParams.set("version", "all");
  if (regionSelect.value) url.searchParams.set("region", regionSelect.value);
  else url.searchParams.delete("region");
  if (gameSearch.value.trim()) url.searchParams.set("q", gameSearch.value.trim());
  else url.searchParams.delete("q");
  if (currentPage > 1) url.searchParams.set("page", String(currentPage));
  else url.searchParams.delete("page");
  window.history.replaceState(null, "", url.href);
}

// Adds a return URL so the details page can link back to this game, region, and page.
function createDetailsUrl(pokemonId) {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "gameExplorer";
  const detailsUrl = new URL("details.html", window.location.href);
  detailsUrl.searchParams.set("id", pokemonId);
  detailsUrl.searchParams.set("return", returnUrl.href);
  return detailsUrl.href;
}

// Reads a JSON response with shared retry handling when available.
async function fetchJSON(url) {
  if (window.PokeApiHelper) return window.PokeApiHelper.fetchJSON(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`PokéAPI request failed (${response.status})`);
  return response.json();
}

// Formats API slugs into readable labels.
function titleCase(value) {
  return value.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

// Shows a status message accessibly.
function showStatus(message, visible = true) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !visible);
}

// Returns a Pokémon record, reusing data already fetched during this visit (REST fallback).
async function getPokemon(item) {
  if (item.cardReady) return item;
  if (!pokemonCache.has(item.url)) {
    const request = fetchJSON(item.url).catch(error => {
      pokemonCache.delete(item.url);
      throw error;
    });
    pokemonCache.set(item.url, request);
  }
  return pokemonCache.get(item.url);
}

// Normalizes a GraphQL Pokémon row into the shared card format.
function mapGraphQLPokemon(item) {
  const spriteRow = item.pokemonsprites?.[0] || {};
  return {
    id: item.id,
    speciesId: item.pokemon_species_id || item.id,
    name: item.name,
    url: `${API_URL}/pokemon/${item.id}/`,
    types: (item.pokemontypes || []).map(entry => entry.type.name),
    artwork: spriteRow.artwork || "",
    front: spriteRow.front || "",
    cardReady: true
  };
}

// Builds a result card from either compact GraphQL data or a full REST record.
function createPokemonCard(pokemon) {
  const image =
    pokemon.artwork ||
    pokemon.front ||
    pokemon.sprites?.other?.["official-artwork"]?.front_default ||
    pokemon.sprites?.front_default ||
    "";
  const typeNames = (pokemon.types || []).map(entry =>
    typeof entry === "string" ? entry : entry.type.name
  );
  const types = typeNames.map(typeName => `<span class="type-badge type-${typeName}">${typeName}</span>`).join("");

  return `<article class="pokemon-card">
    <span class="card-number">#${String(pokemon.id).padStart(4, "0")}</span>
    <div class="card-art"><img src="${image}" alt="${pokemon.name}" loading="lazy"></div>
    <h3 class="card-name">${titleCase(pokemon.name)}</h3>
    <div class="type-list">${types}</div>
    <a class="details-button" href="${createDetailsUrl(pokemon.id)}" aria-label="View ${pokemon.name} details">View details <span aria-hidden="true">→</span></a>
  </article>`;
}

// Applies the text search to the loaded Pokémon and resets pagination.
function applySearch() {
  const query = gameSearch.value.trim().toLowerCase().replace(/^#/, "");
  filteredPokemon = gamePokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query);
  currentPage = 1;
  renderPage();
}

// Renders the current result page and its pagination state.
async function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredPokemon.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  updateGameUrl();
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredPokemon.slice(start, start + PAGE_SIZE);
  resultCount.textContent = filteredPokemon.length.toLocaleString();
  pageLabel.textContent = filteredPokemon.length ? `Page ${currentPage} of ${totalPages}` : "";
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages || !filteredPokemon.length;

  if (!pageItems.length) {
    pokemonGrid.innerHTML = "";
    showStatus(
      gamePokemon.length
        ? "No Pokémon match that search."
        : "No Pokémon were found for this game version and region in PokéAPI."
    );
    return;
  }

  if (pageItems.every(item => item.cardReady)) {
    pokemonGrid.innerHTML = pageItems.map(createPokemonCard).join("");
    showStatus("", false);
    return;
  }

  pokemonGrid.innerHTML = "";
  showStatus("Loading Pokémon...");
  try {
    const records = await Promise.all(pageItems.map(getPokemon));
    pokemonGrid.innerHTML = records.map(createPokemonCard).join("");
    showStatus("", false);
  } catch (error) {
    showStatus("Unable to load these Pokémon. Check your connection and try again.");
    console.error(error);
  }
}

// Updates the Region dropdown, narrowing choices to the regions in the selected game.
function populateRegionOptions(selectedVersion, { preferredRegion = "", autoSelectSingle = true } = {}) {
  const gameRegions = selectedVersion ? (versionRegionsMap.get(selectedVersion) || []) : allRegions;
  regionSelect.replaceChildren();

  const allOption = document.createElement("option");
  allOption.value = "";
  if (selectedVersion) {
    allOption.textContent = gameRegions.length
      ? (gameRegions.length > 1 ? `All regions (${gameRegions.map(titleCase).join(", ")})` : "All regions")
      : "No regions listed for this game";
  } else {
    allOption.textContent = "All regions";
  }
  regionSelect.appendChild(allOption);

  gameRegions.forEach(regionName => {
    const option = document.createElement("option");
    option.value = regionName;
    option.textContent = titleCase(regionName);
    regionSelect.appendChild(option);
  });

  if (preferredRegion && gameRegions.includes(preferredRegion)) {
    regionSelect.value = preferredRegion;
  } else if (selectedVersion && autoSelectSingle && gameRegions.length === 1) {
    regionSelect.value = gameRegions[0];
  } else {
    regionSelect.value = "";
  }

  regionSelect.disabled = Boolean(selectedVersion && gameRegions.length === 0);
}

// Loads all Pokémon appearing in a game version via a single cached GraphQL query.
async function loadVersionFromGraphQL(version) {
  if (!window.PokeApiHelper) throw new Error("PokeApiHelper is unavailable.");

  return window.PokeApiHelper.loadWithCache(`game_version_v2:${version}`, async () => {
    const data = await window.PokeApiHelper.queryGraphQL(
      `query($version: String!) {
        pokemon(
          where: {pokemongameindices: {version: {name: {_eq: $version}}}}
          order_by: {id: asc}
        ) {
          id
          name
          pokemon_species_id
          pokemontypes(order_by: {slot: asc}) { type { name } }
          pokemonsprites {
            artwork: sprites(path: "other.official-artwork.front_default")
            front: sprites(path: "front_default")
          }
        }
      }`,
      { version }
    );

    if (data.pokemon?.length) {
      return data.pokemon.map(mapGraphQLPokemon);
    }

    // Some newer versions (like Shield DLCs or Champions) expose regional Pokédexes instead of game_indices.
    const dexFallback = await window.PokeApiHelper.queryGraphQL(
      `query($version: String!) {
        pokemon(
          where: {
            is_default: {_eq: true},
            pokemonspecy: {pokemondexnumbers: {pokedex: {pokedexversiongroups: {versiongroup: {versions: {name: {_eq: $version}}}}}}}
          },
          order_by: {id: asc}
        ) {
          id
          name
          pokemon_species_id
          pokemontypes(order_by: {slot: asc}) { type { name } }
          pokemonsprites {
            artwork: sprites(path: "other.official-artwork.front_default")
            front: sprites(path: "front_default")
          }
        }
      }`,
      { version }
    );

    return (dexFallback.pokemon || []).map(mapGraphQLPokemon);
  });
}

// Loads all default Pokémon belonging to a PokéAPI region via its regional Pokédexes.
async function loadRegionFromGraphQL(region) {
  if (!window.PokeApiHelper) throw new Error("PokeApiHelper is unavailable.");

  return window.PokeApiHelper.loadWithCache(`region_pokemon_v1:${region}`, async () => {
    const data = await window.PokeApiHelper.queryGraphQL(
      `query($region: String!) {
        pokemon(
          where: {
            is_default: {_eq: true},
            pokemonspecy: {pokemondexnumbers: {pokedex: {region: {name: {_eq: $region}}}}}
          },
          order_by: {id: asc}
        ) {
          id
          name
          pokemon_species_id
          pokemontypes(order_by: {slot: asc}) { type { name } }
          pokemonsprites {
            artwork: sprites(path: "other.official-artwork.front_default")
            front: sprites(path: "front_default")
          }
        }
      }`,
      { region }
    );

    return (data.pokemon || []).map(mapGraphQLPokemon);
  });
}

// Fallback REST scanner for a game version when GraphQL cannot be reached.
async function loadVersionFromREST(version, sequence) {
  if (!pokemonIndex.length) {
    const pokemon = await fetchJSON(`${API_URL}/pokemon?limit=2000&offset=0`);
    pokemonIndex = pokemon.results.map(item => ({
      name: item.name,
      url: item.url,
      id: Number(item.url.split("/").filter(Boolean).pop())
    }));
  }

  const found = [];
  let completed = 0;

  const inspectPokemon = async item => {
    if (sequence !== loadSequence) return;
    const pokemon = await getPokemon(item);
    const speciesId = Number(pokemon.species?.url?.split("/").filter(Boolean).pop()) || pokemon.id;
    if (pokemon.game_indices?.some(entry => entry.version.name === version)) {
      found.push({ name: pokemon.name, id: pokemon.id, speciesId, url: item.url });
    }
    completed += 1;
    if (completed % 100 === 0) {
      showStatus(`Checking game appearances: ${completed.toLocaleString()} of ${pokemonIndex.length.toLocaleString()} Pokémon...`);
    }
  };

  if (window.PokeApiHelper) {
    await window.PokeApiHelper.mapWithConcurrency(pokemonIndex, 20, inspectPokemon);
  } else {
    let cursor = 0;
    const worker = async () => {
      while (cursor < pokemonIndex.length && sequence === loadSequence) {
        await inspectPokemon(pokemonIndex[cursor++]);
      }
    };
    await Promise.all(Array.from({ length: 12 }, worker));
  }

  return found.sort((a, b) => a.id - b.id);
}

// Fallback REST loader for a region's Pokédexes when GraphQL cannot be reached.
async function loadRegionFromREST(region) {
  const regionData = await fetchJSON(`${API_URL}/region/${encodeURIComponent(region)}`);
  const pokedexResources = regionData.pokedexes || [];
  if (!pokedexResources.length) return [];

  const pokedexes = await Promise.all(pokedexResources.map(entry => fetchJSON(entry.url)));
  const speciesMap = new Map();
  pokedexes.forEach(pokedex => {
    (pokedex.pokemon_entries || []).forEach(entry => {
      const speciesId = Number(entry.pokemon_species?.url?.split("/").filter(Boolean).pop());
      const speciesName = entry.pokemon_species?.name;
      if (!speciesId || speciesMap.has(speciesId)) return;
      speciesMap.set(speciesId, {
        id: speciesId,
        speciesId,
        name: speciesName,
        url: `${API_URL}/pokemon/${speciesId}/`
      });
    });
  });

  return [...speciesMap.values()].sort((a, b) => a.id - b.id);
}

// Loads Pokémon for the active game version, region, or both combined.
async function fetchVersionPokemon(version, sequence) {
  try {
    return await loadVersionFromGraphQL(version);
  } catch (graphqlError) {
    console.warn("Falling back to PokéAPI REST game lookup:", graphqlError);
    return loadVersionFromREST(version, sequence);
  }
}

async function fetchRegionPokemon(region) {
  try {
    return await loadRegionFromGraphQL(region);
  } catch (graphqlError) {
    console.warn("Falling back to PokéAPI REST region lookup:", graphqlError);
    return loadRegionFromREST(region);
  }
}

// Formats the results heading to match the active game and region filters.
function buildHeadingTitle(version, region) {
  if (version && region) return `${titleCase(version)} · ${titleCase(region)}`;
  if (version) return titleCase(version);
  if (region) return `${titleCase(region)} Region`;
  return "Choose a game or region";
}

// Loads Pokémon matching the selected game version and/or region while showing the Poké Ball loader.
async function loadFilteredSelection({ restoreState = false } = {}) {
  const version = gameSelect.value;
  const region = regionSelect.value;
  const sequence = ++loadSequence;

  if (!restoreState) {
    gameSearch.value = "";
    currentPage = 1;
  }

  gameTitle.textContent = buildHeadingTitle(version, region);

  if (!version && !region) {
    gamePokemon = [];
    filteredPokemon = [];
    gameSearch.disabled = true;
    resultCount.textContent = "—";
    pokemonGrid.innerHTML = "";
    pageLabel.textContent = "";
    updateGameUrl();
    showStatus("Choose a game version or region to see its Pokémon.");
    return;
  }

  gameSelect.disabled = true;
  regionSelect.disabled = true;
  gameSearch.disabled = true;
  pokemonGrid.innerHTML = "";
  resultCount.textContent = "…";
  updateGameUrl();

  const loadingLabel = version && region
    ? `Finding ${titleCase(region)} Pokémon in ${titleCase(version)}...`
    : version
      ? `Finding Pokémon in ${titleCase(version)}...`
      : `Finding Pokémon in ${titleCase(region)}...`;
  showStatus(loadingLabel);
  window.showPageLoader?.(loadingLabel);

  try {
    let matched;
    if (version && region) {
      const [versionList, regionList] = await Promise.all([
        fetchVersionPokemon(version, sequence),
        fetchRegionPokemon(region)
      ]);
      if (sequence !== loadSequence) return;
      const regionSpeciesIds = new Set(regionList.map(pokemon => pokemon.speciesId || pokemon.id));
      matched = versionList.filter(pokemon => regionSpeciesIds.has(pokemon.speciesId || pokemon.id));
    } else if (version) {
      matched = await fetchVersionPokemon(version, sequence);
    } else {
      matched = await fetchRegionPokemon(region);
    }

    if (sequence !== loadSequence) return;

    gamePokemon = matched;
    gameSearch.disabled = false;
    const query = gameSearch.value.trim().toLowerCase().replace(/^#/, "");
    filteredPokemon = gamePokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query);
    if (!restoreState) currentPage = 1;
    await renderPage();
  } catch (error) {
    if (sequence !== loadSequence) return;
    showStatus("Could not load Pokémon for this selection. Please try again.");
    console.error(error);
  } finally {
    if (sequence === loadSequence) {
      gameSelect.disabled = false;
      const hasNarrowedRegions = !(version && (versionRegionsMap.get(version) || []).length === 0);
      regionSelect.disabled = !hasNarrowedRegions;
      window.hidePageLoader?.();
    }
  }
}

// Loads all game versions, regions, and version-to-region mappings using cached GraphQL with REST fallback.
async function loadGameAndRegionMetadata() {
  if (window.PokeApiHelper) {
    try {
      return await window.PokeApiHelper.loadWithCache("games_metadata_v2", async () => {
        const data = await window.PokeApiHelper.queryGraphQL(`{
          version(order_by: {id: asc}) {
            name
            versiongroup {
              versiongroupregions {
                region { name }
              }
            }
          }
          region(order_by: {id: asc}) {
            name
          }
        }`);

        return {
          versions: (data.version || []).map(version => ({
            name: version.name,
            regions: (version.versiongroup?.versiongroupregions || [])
              .map(entry => entry.region?.name)
              .filter(Boolean)
          })),
          regions: (data.region || []).map(region => region.name)
        };
      });
    } catch (graphqlError) {
      console.warn("Falling back to PokéAPI REST metadata:", graphqlError);
    }
  }

  const [versionsResponse, regionsResponse, versionGroupsResponse] = await Promise.all([
    fetchJSON(`${API_URL}/version?limit=100&offset=0`),
    fetchJSON(`${API_URL}/region?limit=50&offset=0`),
    fetchJSON(`${API_URL}/version-group?limit=100&offset=0`)
  ]);

  const groupDetails = await Promise.all(
    versionGroupsResponse.results.map(group => fetchJSON(group.url))
  );
  const versionToRegions = new Map();
  groupDetails.forEach(group => {
    const regionNames = (group.regions || []).map(region => region.name);
    (group.versions || []).forEach(version => {
      versionToRegions.set(version.name, regionNames);
    });
  });

  return {
    versions: versionsResponse.results.map(version => ({
      name: version.name,
      regions: versionToRegions.get(version.name) || []
    })),
    regions: regionsResponse.results.map(region => region.name)
  };
}

// Initializes versions, regions, default selections (Red / Kanto), or restored URL filters.
async function initializePage() {
  try {
    const metadata = await loadGameAndRegionMetadata();
    allVersions = metadata.versions.map(version => version.name);
    allRegions = metadata.regions;
    versionRegionsMap.clear();
    metadata.versions.forEach(version => versionRegionsMap.set(version.name, version.regions));

    gameSelect.innerHTML = '<option value="">All games</option>';
    allVersions.forEach(name => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = titleCase(name);
      gameSelect.appendChild(option);
    });
    gameSelect.disabled = false;

    const params = new URLSearchParams(window.location.search);
    const hasVersionParam = params.has("version");
    const hasRegionParam = params.has("region");

    let initialVersion = "";
    let initialRegion = "";

    if (!hasVersionParam && !hasRegionParam) {
      initialVersion = allVersions.includes(DEFAULT_GAME_VERSION) ? DEFAULT_GAME_VERSION : (allVersions[0] || "");
      initialRegion = allRegions.includes(DEFAULT_REGION) ? DEFAULT_REGION : "";
    } else {
      const rawVersion = params.get("version") || "";
      initialVersion = rawVersion === "all" ? "" : (allVersions.includes(rawVersion) ? rawVersion : "");
      const rawRegion = params.get("region") || "";
      initialRegion = allRegions.includes(rawRegion) ? rawRegion : "";
    }

    gameSelect.value = initialVersion;
    populateRegionOptions(initialVersion, {
      preferredRegion: initialRegion,
      autoSelectSingle: !hasRegionParam || Boolean(initialRegion)
    });

    gameSearch.value = params.get("q") || "";
    const requestedPage = Number(params.get("page"));
    currentPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

    await loadFilteredSelection({ restoreState: true });
  } catch (error) {
    showStatus("Could not connect to PokéAPI. Refresh the page to try again.");
    console.error(error);
  } finally {
    // Clears the shared loading screen once initial filters and results are ready.
    if (window.PokeApiHelper) window.PokeApiHelper.signalPageReady();
    else window.dispatchEvent(new Event("page-data-ready"));
  }
}

// Updates available regions and loads Pokémon when the selected game changes.
gameSelect.addEventListener("change", () => {
  populateRegionOptions(gameSelect.value, {
    preferredRegion: gameSelect.value ? "" : regionSelect.value,
    autoSelectSingle: true
  });
  loadFilteredSelection();
});

// Filters Pokémon when the selected region changes.
regionSelect.addEventListener("change", () => {
  loadFilteredSelection();
});

// Filters the loaded results as the user types.
gameSearch.addEventListener("input", applySearch);
// Moves forward through the result pages.
nextButton.addEventListener("click", () => { currentPage += 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });
// Moves backward through the result pages.
prevButton.addEventListener("click", () => { currentPage -= 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });

// Starts loading game versions, regions, and the default selection.
initializePage();
