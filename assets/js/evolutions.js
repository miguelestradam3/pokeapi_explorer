// Uses the PokéAPI evolution-chain resource to find Pokémon that can evolve.
const API_URL = "https://pokeapi.co/api/v2";
// Keeps the result list short enough to browse comfortably.
const PAGE_SIZE = 24;
// Stores Pokémon that have one or more next-stage evolutions.
let evolvingPokemon = [];
// Stores the currently searched result set.
let filteredPokemon = [];
// Tracks the page currently shown.
const initialEvolutionParams = new URLSearchParams(window.location.search);
const initialEvolutionPage = Number(initialEvolutionParams.get("page"));
let currentPage = Number.isInteger(initialEvolutionPage) && initialEvolutionPage > 0 ? initialEvolutionPage : 1;

// Gets the elements used to search and render evolution results.
const evolutionSearch = document.getElementById("evolutionSearch");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const statusMessage = document.getElementById("statusMessage");
const pokemonGrid = document.getElementById("pokemonGrid");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

// Stores the search text and page number in the shareable URL.
function updateEvolutionUrl() {
  const url = new URL(window.location.href);
  if (evolutionSearch.value.trim()) url.searchParams.set("q", evolutionSearch.value.trim());
  else url.searchParams.delete("q");
  if (currentPage > 1) url.searchParams.set("page", String(currentPage));
  else url.searchParams.delete("page");
  window.history.replaceState(null, "", url.href);
}

// Adds a return URL so Pokémon details can return to this result page.
function createDetailsUrl(pokemonName) {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "evolutionExplorer";
  const detailsUrl = new URL("details.html", window.location.href);
  detailsUrl.searchParams.set("id", pokemonName);
  detailsUrl.searchParams.set("return", returnUrl.href);
  return detailsUrl.href;
}

// Fetches JSON from the API and reports unsuccessful responses.
async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`PokéAPI request failed (${response.status})`);
  return response.json();
}

// Turns a PokéAPI slug into a readable Pokémon name.
function titleCase(value) {
  return value.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

// Updates the page's loading, error, and empty-result message.
function showStatus(message, visible = true) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !visible);
}

// Collects only nodes that have at least one next evolution in their chain.
function collectEvolvingPokemon(node, results) {
  const nextStages = node.evolves_to || [];
  if (nextStages.length) {
    const id = Number(node.species.url.split("/").filter(Boolean).pop());
    results.push({
      name: node.species.name,
      id,
      nextStages: nextStages.map(stage => stage.species.name)
    });
  }
  nextStages.forEach(stage => collectEvolvingPokemon(stage, results));
}

// Builds a Pokémon card with its immediate next evolution options.
function createPokemonCard(pokemon) {
  const nextStages = pokemon.nextStages.map(name => `<span class="evolution-stage">${titleCase(name)}</span>`).join("");
  const image = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemon.id}.png`;
  return `<article class="pokemon-card evolution-card">
    <span class="card-number">#${String(pokemon.id).padStart(4, "0")}</span>
    <div class="card-art"><img src="${image}" alt="${pokemon.name}" loading="lazy" onerror="this.hidden=true"></div>
    <h3 class="card-name">${titleCase(pokemon.name)}</h3>
    <p class="evolution-label">Can evolve into</p>
    <div class="evolution-stages">${nextStages}</div>
    <a class="details-button" href="${createDetailsUrl(pokemon.name)}" aria-label="View ${pokemon.name} details">View details <span aria-hidden="true">→</span></a>
  </article>`;
}

// Renders the current result page with its pagination state.
function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredPokemon.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  updateEvolutionUrl();
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredPokemon.slice(start, start + PAGE_SIZE);
  resultCount.textContent = filteredPokemon.length.toLocaleString();
  pageLabel.textContent = filteredPokemon.length ? `Page ${currentPage} of ${totalPages}` : "";
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages || !filteredPokemon.length;
  pokemonGrid.innerHTML = pageItems.map(createPokemonCard).join("");
  if (!pageItems.length) {
    showStatus(evolvingPokemon.length ? "No Pokémon match that search." : "No Pokémon that can evolve were found.");
    return;
  }
  showStatus("", false);
}

// Filters the evolvable Pokémon by name or Pokédex number.
function applySearch() {
  const query = evolutionSearch.value.trim().toLowerCase().replace(/^#/, "");
  filteredPokemon = evolvingPokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query);
  currentPage = 1;
  renderPage();
}

// Loads all evolution chains, keeping concurrency limited while reporting progress.
async function initializeEvolutions() {
  try {
    const index = await fetchJSON(`${API_URL}/evolution-chain?limit=1000&offset=0`);
    const chains = index.results;
    const results = [];
    let cursor = 0;
    let completed = 0;
    const worker = async () => {
      while (cursor < chains.length) {
        const chain = chains[cursor++];
        const data = await fetchJSON(chain.url);
        collectEvolvingPokemon(data.chain, results);
        completed += 1;
        if (completed % 25 === 0 || completed === chains.length) {
          const progress = `Loading evolution chains: ${completed.toLocaleString()} of ${chains.length.toLocaleString()}...`;
          showStatus(progress);
          window.showPageLoader(progress);
        }
      }
    };
    await Promise.all(Array.from({ length: 12 }, worker));
    evolvingPokemon = results.sort((a, b) => a.id - b.id || a.name.localeCompare(b.name));
    evolutionSearch.value = initialEvolutionParams.get("q") || "";
    const query = evolutionSearch.value.trim().toLowerCase().replace(/^#/, "");
    filteredPokemon = evolvingPokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query);
    evolutionSearch.disabled = false;
    renderPage();
  } catch (error) {
    showStatus("Could not load evolution data. Refresh the page to try again.");
    console.error(error);
  } finally {
    // Lets the shared loader close when the results or an error message are ready.
    window.dispatchEvent(new Event("page-data-ready"));
  }
}

// Filters results immediately as the visitor types.
evolutionSearch.addEventListener("input", applySearch);
// Advances to the next result page.
nextButton.addEventListener("click", () => { currentPage += 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });
// Returns to the previous result page.
prevButton.addEventListener("click", () => { currentPage -= 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });

// Starts loading the evolution-chain index and its chain data.
initializeEvolutions();
