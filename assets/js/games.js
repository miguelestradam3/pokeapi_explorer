// Uses the public PokéAPI v2 endpoint for game and Pokémon data.
const API_URL = "https://pokeapi.co/api/v2";
// Keeps the number of cards manageable while browsing game results.
const PAGE_SIZE = 24;
// Caches Pokémon records so selecting another version does not repeat completed requests.
const pokemonCache = new Map();
// Stores the full Pokémon index returned by PokéAPI.
let pokemonIndex = [];
// Stores Pokémon found in the currently selected version.
let gamePokemon = [];
// Stores Pokémon visible after the optional search filter.
let filteredPokemon = [];
// Tracks the current result page.
const initialGameParams = new URLSearchParams(window.location.search);
const initialGamePage = Number(initialGameParams.get("page"));
let currentPage = Number.isInteger(initialGamePage) && initialGamePage > 0 ? initialGamePage : 1;
// Invalidates an older version load when the user chooses another version.
let loadSequence = 0;

// Gets the controls and result elements used by this page.
const gameSelect = document.getElementById("gameSelect");
const gameSearch = document.getElementById("gameSearch");
const gameTitle = document.getElementById("gameTitle");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const statusMessage = document.getElementById("statusMessage");
const pokemonGrid = document.getElementById("pokemonGrid");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

// Stores the chosen game version, search text, and page in the shareable URL.
function updateGameUrl() {
  const url = new URL(window.location.href);
  if (gameSelect.value) url.searchParams.set("version", gameSelect.value);
  else url.searchParams.delete("version");
  if (gameSearch.value.trim()) url.searchParams.set("q", gameSearch.value.trim());
  else url.searchParams.delete("q");
  if (currentPage > 1) url.searchParams.set("page", String(currentPage));
  else url.searchParams.delete("page");
  window.history.replaceState(null, "", url.href);
}

// Adds a return URL so the details page can link back to this game and page.
function createDetailsUrl(pokemonId) {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "gameExplorer";
  const detailsUrl = new URL("details.html", window.location.href);
  detailsUrl.searchParams.set("id", pokemonId);
  detailsUrl.searchParams.set("return", returnUrl.href);
  return detailsUrl.href;
}

// Reads a JSON response and raises a useful error when the API rejects the request.
async function fetchJSON(url) {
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

// Returns a Pokémon record, reusing data already fetched during this visit.
async function getPokemon(item) {
  if (!pokemonCache.has(item.url)) {
    const request = fetchJSON(item.url).catch(error => {
      pokemonCache.delete(item.url);
      throw error;
    });
    pokemonCache.set(item.url, request);
  }
  return pokemonCache.get(item.url);
}

// Builds a result card with the same appearance and details link as the main listing.
function createPokemonCard(pokemon) {
  const image = pokemon.sprites.other?.["official-artwork"]?.front_default || pokemon.sprites.front_default || "";
  const types = pokemon.types.map(entry => `<span class="type-badge type-${entry.type.name}">${entry.type.name}</span>`).join("");
  return `<article class="pokemon-card">
    <span class="card-number">#${String(pokemon.id).padStart(4, "0")}</span>
    <div class="card-art"><img src="${image}" alt="${pokemon.name}" loading="lazy"></div>
    <h3 class="card-name">${titleCase(pokemon.name)}</h3>
    <div class="type-list">${types}</div>
    <a class="details-button" href="${createDetailsUrl(pokemon.id)}" aria-label="View ${pokemon.name} details">View details <span aria-hidden="true">→</span></a>
  </article>`;
}

// Applies the text search to the selected game's Pokémon and resets pagination.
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
  pokemonGrid.innerHTML = "";
  if (!pageItems.length) {
    showStatus(gamePokemon.length ? "No Pokémon match that search." : "No Pokémon were found for this game version.");
    return;
  }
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

// Loads Pokémon records with a bounded number of concurrent API requests.
async function loadVersion(version, { restoreState = false } = {}) {
  const sequence = ++loadSequence;
  gameSelect.disabled = true;
  gameSearch.disabled = true;
  pokemonGrid.innerHTML = "";
  resultCount.textContent = "…";
  gameTitle.textContent = titleCase(version);
  if (!restoreState) {
    gameSearch.value = "";
    currentPage = 1;
  }
  updateGameUrl();
  showStatus(`Checking Pokémon game data for ${titleCase(version)}...`);
  window.showPageLoader(`Finding Pokémon in ${titleCase(version)}...`);
  try {
    const found = [];
    let cursor = 0;
    let completed = 0;
    const worker = async () => {
      while (cursor < pokemonIndex.length && sequence === loadSequence) {
        const item = pokemonIndex[cursor++];
        const pokemon = await getPokemon(item);
        if (pokemon.game_indices?.some(entry => entry.version.name === version)) found.push({ name: pokemon.name, id: pokemon.id, url: item.url });
        completed += 1;
        if (completed % 100 === 0) showStatus(`Checking game appearances: ${completed.toLocaleString()} of ${pokemonIndex.length.toLocaleString()} Pokémon...`);
      }
    };
    await Promise.all(Array.from({ length: 12 }, worker));
    if (sequence !== loadSequence) return;
    gamePokemon = found.sort((a, b) => a.id - b.id);
    gameSearch.disabled = false;
    const query = gameSearch.value.trim().toLowerCase().replace(/^#/, "");
    filteredPokemon = gamePokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query);
    if (!restoreState) currentPage = 1;
    await renderPage();
  } catch (error) {
    if (sequence !== loadSequence) return;
    showStatus("Could not check the game data. Please select the version again to retry.");
    console.error(error);
  } finally {
    if (sequence === loadSequence) {
      gameSelect.disabled = false;
      window.hidePageLoader();
    }
  }
}

// Loads all game versions and the Pokémon index used by version searches.
async function initializePage() {
  try {
    const [versions, pokemon] = await Promise.all([
      fetchJSON(`${API_URL}/version?limit=100&offset=0`),
      fetchJSON(`${API_URL}/pokemon?limit=2000&offset=0`)
    ]);
    pokemonIndex = pokemon.results.map(item => ({ name: item.name, url: item.url, id: Number(item.url.split("/").filter(Boolean).pop()) }));
    gameSelect.innerHTML = '<option value="">Select a game version...</option>';
    versions.results.forEach(version => {
      const option = document.createElement("option");
      option.value = version.name;
      option.textContent = titleCase(version.name);
      gameSelect.appendChild(option);
    });
    gameSelect.disabled = false;
    const params = new URLSearchParams(window.location.search);
    const requestedVersion = params.get("version") || "";
    if (versions.results.some(version => version.name === requestedVersion)) {
      gameSelect.value = requestedVersion;
      gameSearch.value = params.get("q") || "";
      const requestedPage = Number(params.get("page"));
      currentPage = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
      await loadVersion(requestedVersion, { restoreState: true });
    } else {
      gameSelect.value = "";
      gameSearch.value = "";
      currentPage = 1;
      updateGameUrl();
      showStatus("Choose a game version to see its Pokémon.");
    }
  } catch (error) {
    showStatus("Could not connect to PokéAPI. Refresh the page to try again.");
    console.error(error);
  } finally {
    // Clears the shared loading screen once versions and the Pokémon index are ready.
    window.dispatchEvent(new Event("page-data-ready"));
  }
}

// Starts a new version lookup when a game is selected.
gameSelect.addEventListener("change", () => {
  if (gameSelect.value) loadVersion(gameSelect.value);
  else {
    loadSequence += 1;
    gamePokemon = [];
    filteredPokemon = [];
    gameSearch.value = "";
    currentPage = 1;
    updateGameUrl();
    gameTitle.textContent = "Choose a game";
    resultCount.textContent = "—";
    pokemonGrid.innerHTML = "";
    pageLabel.textContent = "";
    showStatus("Choose a game version to see its Pokémon.");
  }
});
// Filters the loaded game results as the user types.
gameSearch.addEventListener("input", applySearch);
// Moves forward through the result pages.
nextButton.addEventListener("click", () => { currentPage += 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });
// Moves backward through the result pages.
prevButton.addEventListener("click", () => { currentPage -= 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });

// Starts loading the available versions and Pokémon index.
initializePage();
