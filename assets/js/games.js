// Uses PokéAPI GraphQL and caching for fast game-version and region Pokémon lookups, with REST fallback.
const API_URL = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 24;
const DEFAULT_GAME_VERSION = "red";
const DEFAULT_REGION = "kanto";
const { titleCase, escapeHTML, resourceId, debounce, fetchJSON, mapWithConcurrency, loadWithCache, queryGraphQL, signalPageReady } = window.PokeApiHelper;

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
let isFilteringSelection = false;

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

function getReturnParam() {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "gameExplorer";
  return encodeURIComponent(returnUrl.href);
}

function showStatus(message, visible = true) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !visible);
}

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

function createPokemonCard(pokemon, returnParam) {
  const image = escapeHTML(
    pokemon.artwork ||
    pokemon.front ||
    pokemon.sprites?.other?.["official-artwork"]?.front_default ||
    pokemon.sprites?.front_default ||
    ""
  );
  const typeNames = (pokemon.types || []).map(entry =>
    typeof entry === "string" ? entry : entry.type.name
  );
  const types = typeNames.map(typeName => {
    const safeType = escapeHTML(typeName);
    return `<span class="type-badge type-${safeType}">${safeType}</span>`;
  }).join("");
  const safeName = escapeHTML(pokemon.name);
  const detailsHref = `details.html?id=${encodeURIComponent(pokemon.id)}&return=${returnParam}`;

  return `<article class="pokemon-card">
    <span class="card-number">#${String(pokemon.id).padStart(4, "0")}</span>
    <div class="card-art"><img src="${image}" alt="${safeName}" loading="lazy" decoding="async"></div>
    <h3 class="card-name">${escapeHTML(titleCase(pokemon.name))}</h3>
    <div class="type-list">${types}</div>
    <a class="details-button" href="${detailsHref}" aria-label="View ${safeName} details">View details <span aria-hidden="true">→</span></a>
  </article>`;
}

function applySearch() {
  const query = gameSearch.value.trim().toLowerCase().replace(/^#/, "");
  filteredPokemon = gamePokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query);
  currentPage = 1;
  renderPage();
}

async function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredPokemon.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  updateGameUrl();
  const returnParam = getReturnParam();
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
    pokemonGrid.innerHTML = pageItems.map(pokemon => createPokemonCard(pokemon, returnParam)).join("");
    showStatus("", false);
    return;
  }

  pokemonGrid.innerHTML = "";
  showStatus("Loading Pokémon...");
  if (!isFilteringSelection) window.showPageLoader?.("Loading Pokémon...");
  try {
    const records = await Promise.all(pageItems.map(getPokemon));
    pokemonGrid.innerHTML = records.map(pokemon => createPokemonCard(pokemon, returnParam)).join("");
    showStatus("", false);
  } catch (error) {
    showStatus("Unable to load these Pokémon. Check your connection and try again.");
    console.error(error);
  } finally {
    if (!isFilteringSelection) window.hidePageLoader?.();
  }
}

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

const GRAPHQL_POKEMON_FIELDS = `
  id
  name
  pokemon_species_id
  pokemontypes(order_by: {slot: asc}) { type { name } }
  pokemonsprites {
    artwork: sprites(path: "other.official-artwork.front_default")
    front: sprites(path: "front_default")
  }`;

async function loadVersionFromGraphQL(version) {
  return loadWithCache(`game_version_v2:${version}`, async () => {
    const data = await queryGraphQL(
      `query($version: String!) {
        pokemon(where: {pokemongameindices: {version: {name: {_eq: $version}}}}, order_by: {id: asc}) {
          ${GRAPHQL_POKEMON_FIELDS}
        }
      }`,
      { version }
    );

    if (data.pokemon?.length) return data.pokemon.map(mapGraphQLPokemon);

    const dexFallback = await queryGraphQL(
      `query($version: String!) {
        pokemon(
          where: {
            is_default: {_eq: true},
            pokemonspecy: {pokemondexnumbers: {pokedex: {pokedexversiongroups: {versiongroup: {versions: {name: {_eq: $version}}}}}}}
          },
          order_by: {id: asc}
        ) {
          ${GRAPHQL_POKEMON_FIELDS}
        }
      }`,
      { version }
    );

    return (dexFallback.pokemon || []).map(mapGraphQLPokemon);
  });
}

async function loadRegionFromGraphQL(region) {
  return loadWithCache(`region_pokemon_v1:${region}`, async () => {
    const data = await queryGraphQL(
      `query($region: String!) {
        pokemon(
          where: {
            is_default: {_eq: true},
            pokemonspecy: {pokemondexnumbers: {pokedex: {region: {name: {_eq: $region}}}}}
          },
          order_by: {id: asc}
        ) {
          ${GRAPHQL_POKEMON_FIELDS}
        }
      }`,
      { region }
    );

    return (data.pokemon || []).map(mapGraphQLPokemon);
  });
}

async function loadVersionFromREST(version, sequence) {
  if (!pokemonIndex.length) {
    const pokemon = await fetchJSON(`${API_URL}/pokemon?limit=2000&offset=0`);
    pokemonIndex = pokemon.results.map(item => ({
      name: item.name,
      url: item.url,
      id: resourceId(item.url)
    }));
  }

  const found = [];
  let completed = 0;

  await mapWithConcurrency(pokemonIndex, 20, async item => {
    if (sequence !== loadSequence) return;
    const pokemon = await getPokemon(item);
    const speciesId = resourceId(pokemon.species) || pokemon.id;
    if (pokemon.game_indices?.some(entry => entry.version.name === version)) {
      found.push({ name: pokemon.name, id: pokemon.id, speciesId, url: item.url });
    }
    completed += 1;
    if (completed % 100 === 0) {
      const progress = `Checking game appearances: ${completed.toLocaleString()} of ${pokemonIndex.length.toLocaleString()} Pokémon...`;
      showStatus(progress);
      window.showPageLoader?.(progress);
    }
  });

  return found.sort((a, b) => a.id - b.id);
}

async function loadRegionFromREST(region) {
  const regionData = await fetchJSON(`${API_URL}/region/${encodeURIComponent(region)}`);
  const pokedexResources = regionData.pokedexes || [];
  if (!pokedexResources.length) return [];

  const pokedexes = await Promise.all(pokedexResources.map(entry => fetchJSON(entry.url)));
  const speciesMap = new Map();
  pokedexes.forEach(pokedex => {
    (pokedex.pokemon_entries || []).forEach(entry => {
      const speciesId = resourceId(entry.pokemon_species);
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

function buildHeadingTitle(version, region) {
  if (version && region) return `${titleCase(version)} · ${titleCase(region)}`;
  if (version) return titleCase(version);
  if (region) return `${titleCase(region)} Region`;
  return "Choose a game or region";
}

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
  isFilteringSelection = true;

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
      isFilteringSelection = false;
      gameSelect.disabled = false;
      const hasNarrowedRegions = !(version && (versionRegionsMap.get(version) || []).length === 0);
      regionSelect.disabled = !hasNarrowedRegions;
      window.hidePageLoader?.();
    }
  }
}

async function loadGameAndRegionMetadata() {
  try {
    return await loadWithCache("games_metadata_v2", async () => {
      const data = await queryGraphQL(`{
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
    signalPageReady();
  }
}

gameSelect.addEventListener("change", () => {
  populateRegionOptions(gameSelect.value, {
    preferredRegion: gameSelect.value ? "" : regionSelect.value,
    autoSelectSingle: true
  });
  loadFilteredSelection();
});

regionSelect.addEventListener("change", () => {
  loadFilteredSelection();
});

gameSearch.addEventListener("input", debounce(applySearch));
nextButton.addEventListener("click", () => { currentPage += 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });
prevButton.addEventListener("click", () => { currentPage -= 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });

initializePage();
