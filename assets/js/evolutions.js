// Uses PokéAPI evolution chains to find Pokémon that can evolve, using cached GraphQL with REST fallback.
const API_URL = "https://pokeapi.co/api/v2";
const PAGE_SIZE = 24;
const { titleCase, escapeHTML, resourceId, debounce, fetchJSON, mapWithConcurrency, loadWithCache, queryGraphQL, signalPageReady } = window.PokeApiHelper;

let evolvingPokemon = [];
let filteredPokemon = [];
const initialEvolutionParams = new URLSearchParams(window.location.search);
const initialEvolutionPage = Number(initialEvolutionParams.get("page"));
let currentPage = Number.isInteger(initialEvolutionPage) && initialEvolutionPage > 0 ? initialEvolutionPage : 1;

const evolutionSearch = document.getElementById("evolutionSearch");
const resultCount = document.getElementById("resultCount");
const pageLabel = document.getElementById("pageLabel");
const statusMessage = document.getElementById("statusMessage");
const pokemonGrid = document.getElementById("pokemonGrid");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

function updateEvolutionUrl() {
  const url = new URL(window.location.href);
  if (evolutionSearch.value.trim()) url.searchParams.set("q", evolutionSearch.value.trim());
  else url.searchParams.delete("q");
  if (currentPage > 1) url.searchParams.set("page", String(currentPage));
  else url.searchParams.delete("page");
  window.history.replaceState(null, "", url.href);
}

function getReturnParam() {
  const returnUrl = new URL(window.location.href);
  returnUrl.hash = "evolutionExplorer";
  return encodeURIComponent(returnUrl.href);
}

function showStatus(message, visible = true) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("hidden", !visible);
}

// Collects only nodes that have at least one next evolution in their REST chain.
function collectEvolvingPokemon(node, results) {
  const nextStages = node.evolves_to || [];
  if (nextStages.length) {
    results.push({
      name: node.species.name,
      id: resourceId(node.species.url),
      nextStages: nextStages.map(stage => stage.species.name)
    });
  }
  nextStages.forEach(stage => collectEvolvingPokemon(stage, results));
}

function createPokemonCard(pokemon, returnParam) {
  const nextStages = pokemon.nextStages.map(name => `<span class="evolution-stage">${escapeHTML(titleCase(name))}</span>`).join("");
  const image = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemon.id}.png`;
  const safeName = escapeHTML(pokemon.name);
  const detailsHref = `details.html?id=${encodeURIComponent(pokemon.name)}&return=${returnParam}`;
  return `<article class="pokemon-card evolution-card">
    <span class="card-number">#${String(pokemon.id).padStart(4, "0")}</span>
    <div class="card-art"><img src="${image}" alt="${safeName}" loading="lazy" decoding="async" onerror="this.hidden=true"></div>
    <h3 class="card-name">${escapeHTML(titleCase(pokemon.name))}</h3>
    <p class="evolution-label">Can evolve into</p>
    <div class="evolution-stages">${nextStages}</div>
    <a class="details-button" href="${detailsHref}" aria-label="View ${safeName} details">View details <span aria-hidden="true">→</span></a>
  </article>`;
}

function renderPage() {
  const totalPages = Math.max(1, Math.ceil(filteredPokemon.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, totalPages);
  updateEvolutionUrl();
  const returnParam = getReturnParam();
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredPokemon.slice(start, start + PAGE_SIZE);
  resultCount.textContent = filteredPokemon.length.toLocaleString();
  pageLabel.textContent = filteredPokemon.length ? `Page ${currentPage} of ${totalPages}` : "";
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages || !filteredPokemon.length;
  pokemonGrid.innerHTML = pageItems.map(pokemon => createPokemonCard(pokemon, returnParam)).join("");
  if (!pageItems.length) {
    showStatus(evolvingPokemon.length ? "No Pokémon match that search." : "No Pokémon that can evolve were found.");
    return;
  }
  showStatus("", false);
}

function applySearch() {
  const query = evolutionSearch.value.trim().toLowerCase().replace(/^#/, "");
  filteredPokemon = evolvingPokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query);
  currentPage = 1;
  renderPage();
}

// Loads all evolution chains in one cached GraphQL request.
async function loadEvolutionsFromGraphQL() {
  return loadWithCache("evolutions_v1", async () => {
    const data = await queryGraphQL(`{
      evolutionchain(order_by: {id: asc}) {
        id
        pokemonspecies(order_by: {id: asc}) {
          id
          name
          evolves_from_species_id
        }
      }
    }`);

    const results = [];
    (data.evolutionchain || []).forEach(chain => {
      const childrenByParent = new Map();
      (chain.pokemonspecies || []).forEach(species => {
        if (species.evolves_from_species_id == null) return;
        if (!childrenByParent.has(species.evolves_from_species_id)) {
          childrenByParent.set(species.evolves_from_species_id, []);
        }
        childrenByParent.get(species.evolves_from_species_id).push(species.name);
      });

      (chain.pokemonspecies || []).forEach(species => {
        const nextStages = childrenByParent.get(species.id);
        if (nextStages?.length) {
          results.push({ id: species.id, name: species.name, nextStages });
        }
      });
    });

    return results.sort((a, b) => a.id - b.id || a.name.localeCompare(b.name));
  });
}

// Fallback REST loader when GraphQL is unavailable.
async function loadEvolutionsFromREST() {
  const index = await fetchJSON(`${API_URL}/evolution-chain?limit=1000&offset=0`);
  const chains = index.results;
  const results = [];
  let completed = 0;

  await mapWithConcurrency(chains, 18, async chain => {
    const data = await fetchJSON(chain.url);
    collectEvolvingPokemon(data.chain, results);
    completed += 1;
    if (completed % 25 === 0 || completed === chains.length) {
      const progress = `Loading evolution chains: ${completed.toLocaleString()} of ${chains.length.toLocaleString()}...`;
      showStatus(progress);
      window.showPageLoader?.(progress);
    }
  });

  return results.sort((a, b) => a.id - b.id || a.name.localeCompare(b.name));
}

async function initializeEvolutions() {
  try {
    try {
      evolvingPokemon = await loadEvolutionsFromGraphQL();
    } catch (graphqlError) {
      console.warn("Falling back to PokéAPI REST evolution chains:", graphqlError);
      evolvingPokemon = await loadEvolutionsFromREST();
    }

    evolutionSearch.value = initialEvolutionParams.get("q") || "";
    const query = evolutionSearch.value.trim().toLowerCase().replace(/^#/, "");
    filteredPokemon = evolvingPokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query);
    evolutionSearch.disabled = false;
    renderPage();
  } catch (error) {
    showStatus("Could not load evolution data. Refresh the page to try again.");
    console.error(error);
  } finally {
    signalPageReady();
  }
}

evolutionSearch.addEventListener("input", debounce(applySearch));
nextButton.addEventListener("click", () => { currentPage += 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });
prevButton.addEventListener("click", () => { currentPage -= 1; renderPage(); window.scrollTo({ top: 0, behavior: "smooth" }); });

initializeEvolutions();
