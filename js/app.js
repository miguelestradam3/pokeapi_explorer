// Stores the PokéAPI root URL used by all home-page requests.
// Defines or stores a value used by the application.
const API_URL = "https://pokeapi.co/api/v2";
// Sets how many Pokémon cards are displayed on each page.
// Defines or stores a value used by the application.
const PAGE_SIZE = 24;
// Stores the full list of Pokémon names and API URLs.
// Defines or stores a value used by the application.
let allPokemon = [];
// Stores the currently displayed Pokémon after filtering and sorting.
// Defines or stores a value used by the application.
let filteredPokemon = [];
// Stores the current page number.
// Defines or stores a value used by the application.
let currentPage = 1;
// Stores the currently selected type filter.
// Defines or stores a value used by the application.
let selectedType = "";
// Caches detailed Pokémon responses to avoid requesting the same Pokémon repeatedly.
// Defines or stores a value used by the application.
const pokemonCache = new Map();
// Gets the Pokémon grid element from the HTML document.
// Defines or stores a value used by the application.
const pokemonGrid = document.getElementById("pokemonGrid");
// Gets the status message element from the HTML document.
// Defines or stores a value used by the application.
const statusMessage = document.getElementById("statusMessage");
// Gets the search input element from the HTML document.
// Defines or stores a value used by the application.
const searchInput = document.getElementById("searchInput");
// Gets the type dropdown element from the HTML document.
// Defines or stores a value used by the application.
const typeFilter = document.getElementById("typeFilter");
// Gets the sort dropdown element from the HTML document.
// Defines or stores a value used by the application.
const sortFilter = document.getElementById("sortFilter");
// Gets the result count element from the HTML document.
// Defines or stores a value used by the application.
const resultCount = document.getElementById("resultCount");
// Gets the current page label element from the HTML document.
// Defines or stores a value used by the application.
const pageLabel = document.getElementById("pageLabel");
// Gets the previous-page button from the HTML document.
// Defines or stores a value used by the application.
const prevButton = document.getElementById("prevButton");
// Gets the next-page button from the HTML document.
// Defines or stores a value used by the application.
const nextButton = document.getElementById("nextButton");
// Retrieves JSON data from an API URL and handles failed requests.
// Declares an asynchronous operation that may wait for API data.
async function fetchJSON(url) {
  // Defines or stores a value used by the application.
  const response = await fetch(url);
  // Checks a condition before continuing.
  if (!response.ok) throw new Error(`API request failed (${response.status})`);
  // Returns the calculated or prepared result to the caller.
  return response.json();
}
// Converts a Pokémon name into a readable title.
// Declares a reusable function for this part of the application.
function titleCase(value) {
  // Returns the calculated or prepared result to the caller.
  return value.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}
// Creates a type badge using the matching CSS type color.
// Declares a reusable function for this part of the application.
function typeBadge(typeName) {
  // Returns the calculated or prepared result to the caller.
  return `<span class="type-badge type-${typeName}">${typeName}</span>`;
}
// Gets a Pokémon's best available official artwork or a fallback sprite.
// Declares a reusable function for this part of the application.
function getArtwork(pokemon) {
  // Returns the calculated or prepared result to the caller.
  return pokemon.sprites.other?.["official-artwork"]?.front_default || pokemon.sprites.front_default || "";
}
// Loads the available Pokémon types into the type dropdown.
// Declares an asynchronous operation that may wait for API data.
async function loadTypes() {
  // Defines or stores a value used by the application.
  const data = await fetchJSON(`${API_URL}/type`);
  // Performs the next step in the current operation.
  data.results.filter(type => !["unknown", "shadow"].includes(type.name)).forEach(type => {
    // Defines or stores a value used by the application.
    const option = document.createElement("option");
    // Performs the next step in the current operation.
    option.value = type.name;
    // Performs the next step in the current operation.
    option.textContent = titleCase(type.name);
    // Performs the next step in the current operation.
    typeFilter.appendChild(option);
    });
}
// Loads the Pokémon name index, which enables searching across the full Pokédex.
// Declares an asynchronous operation that may wait for API data.
async function loadPokemonIndex() {
  // Defines or stores a value used by the application.
  const data = await fetchJSON(`${API_URL}/pokemon?limit=2000&offset=0`);
  // Performs the next step in the current operation.
  allPokemon = data.results.map(item => ({ name: item.name, url: item.url, id: Number(item.url.split("/").filter(Boolean).pop()) }));
  // Performs the next step in the current operation.
  filteredPokemon = [...allPokemon];
  // Performs the next step in the current operation.
  resultCount.textContent = allPokemon.length.toLocaleString();
  // Performs the next step in the current operation.
  renderPage();
}
// Returns the detailed Pokémon record, using the local cache when possible.
// Declares an asynchronous operation that may wait for API data.
async function getPokemon(url) {
  // Checks a condition before continuing.
  if (pokemonCache.has(url)) return pokemonCache.get(url);
  // Defines or stores a value used by the application.
  const pokemon = await fetchJSON(url);
  // Performs the next step in the current operation.
  pokemonCache.set(url, pokemon);
  // Returns the calculated or prepared result to the caller.
  return pokemon;
}
// Displays a loading, empty, or error message.
// Declares a reusable function for this part of the application.
function showStatus(message, visible = true) {
  // Performs the next step in the current operation.
  statusMessage.textContent = message;
  // Performs the next step in the current operation.
  statusMessage.classList.toggle("hidden", !visible);
}
// Builds a single Pokémon card using data returned by the API.
// Declares a reusable function for this part of the application.
function createPokemonCard(pokemon) {
  // Selects the highest-quality artwork and falls back to the standard sprite.
  // Defines or stores a value used by the application.
  const image = getArtwork(pokemon) || pokemon.sprites.front_default || "";

  // Converts the Pokémon types into their colored badge elements.
  // Defines or stores a value used by the application.
  const types = pokemon.types
    // Performs the next step in the current operation.
    .map(entry => typeBadge(entry.type.name))
    // Performs the next step in the current operation.
    .join("");

  // Returns a card with a separate, keyboard-accessible details button.
  // Returns the calculated or prepared result to the caller.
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
        href="details.html?id=${pokemon.id}"
        aria-label="View ${pokemon.name} details"
      >
        View details <span aria-hidden="true">→</span>
      </a>
    </article>
  `;
}
// Sorts the current result set using the selected sorting option.
// Declares a reusable function for this part of the application.
function sortResults() {
  // Defines or stores a value used by the application.
  const sort = sortFilter.value;
  // Performs the next step in the current operation.
  filteredPokemon.sort((a, b) => {
    // Checks a condition before continuing.
    if (sort === "id-desc") return b.id - a.id;
    // Checks a condition before continuing.
    if (sort === "name-asc") return a.name.localeCompare(b.name);
    // Checks a condition before continuing.
    if (sort === "name-desc") return b.name.localeCompare(a.name);
    // Returns the calculated or prepared result to the caller.
    return a.id - b.id;
    });
}
// Loads and renders the Pokémon for the current page.
// Declares an asynchronous operation that may wait for API data.
async function renderPage() {
  // Defines or stores a value used by the application.
  const totalPages = Math.max(1, Math.ceil(filteredPokemon.length / PAGE_SIZE));
  // Performs the next step in the current operation.
  currentPage = Math.min(currentPage, totalPages);
  // Defines or stores a value used by the application.
  const start = (currentPage - 1) * PAGE_SIZE;
  // Defines or stores a value used by the application.
  const pageItems = filteredPokemon.slice(start, start + PAGE_SIZE);
  // Performs the next step in the current operation.
  pokemonGrid.innerHTML = "";
  // Performs the next step in the current operation.
  resultCount.textContent = filteredPokemon.length.toLocaleString();
  // Performs the next step in the current operation.
  pageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
  // Performs the next step in the current operation.
  prevButton.disabled = currentPage === 1;
  // Performs the next step in the current operation.
  nextButton.disabled = currentPage === totalPages || filteredPokemon.length === 0;
  // Checks a condition before continuing.
  if (!pageItems.length) {
    // Performs the next step in the current operation.
    showStatus("No Pokémon found. Try another search or type.");
    // Returns the calculated or prepared result to the caller.
    return;
    }
  // Performs the next step in the current operation.
  showStatus("Loading Pokémon...", true);
  // Starts a protected block so errors can be handled safely.
  try {
    // Defines or stores a value used by the application.
    const records = await Promise.all(pageItems.map(item => getPokemon(item.url)));
    // Performs the next step in the current operation.
    pokemonGrid.innerHTML = records.map(createPokemonCard).join("");
    // Performs the next step in the current operation.
    showStatus("", false);
  // Performs the next step in the current operation.
  } catch (error) {
    // Performs the next step in the current operation.
    showStatus("Unable to load Pokémon. Please check your connection and try again.");
    // Performs the next step in the current operation.
    console.error(error);
    }
}
// Filters the full Pokémon name index using the search input.
// Declares a reusable function for this part of the application.
function applySearch() {
  // Defines or stores a value used by the application.
  const query = searchInput.value.trim().toLowerCase();
  // Performs the next step in the current operation.
  filteredPokemon = allPokemon.filter(pokemon => pokemon.name.includes(query) || String(pokemon.id) === query.replace(/^#/, ""));
  // Performs the next step in the current operation.
  currentPage = 1;
  // Performs the next step in the current operation.
  sortResults();
  // Performs the next step in the current operation.
  renderPage();
}
// Filters Pokémon by type using the dedicated PokéAPI type endpoint.
// Declares an asynchronous operation that may wait for API data.
async function applyTypeFilter() {
  // Performs the next step in the current operation.
  selectedType = typeFilter.value;
  // Checks a condition before continuing.
  if (!selectedType) {
    // Performs the next step in the current operation.
    applySearch();
    // Returns the calculated or prepared result to the caller.
    return;
    }
  // Performs the next step in the current operation.
  showStatus("Filtering Pokémon by type...");
  // Performs the next step in the current operation.
  pokemonGrid.innerHTML = "";
  // Starts a protected block so errors can be handled safely.
  try {
    // Defines or stores a value used by the application.
    const data = await fetchJSON(`${API_URL}/type/${selectedType}`);
    // Defines or stores a value used by the application.
    const query = searchInput.value.trim().toLowerCase();
    // Defines or stores a value used by the application.
    const names = data.pokemon.map(entry => entry.pokemon.name);
    // Performs the next step in the current operation.
    filteredPokemon = allPokemon.filter(pokemon => names.includes(pokemon.name) && (pokemon.name.includes(query) || String(pokemon.id) === query.replace(/^#/, "")));
    // Performs the next step in the current operation.
    currentPage = 1;
    // Performs the next step in the current operation.
    sortResults();
    // Performs the next step in the current operation.
    renderPage();
  // Performs the next step in the current operation.
  } catch (error) {
    // Performs the next step in the current operation.
    showStatus("Unable to filter Pokémon. Please try again.");
    // Performs the next step in the current operation.
    console.error(error);
    }
}
// Updates the search results while respecting the selected type.
// Declares a reusable function for this part of the application.
function handleSearch() {
  // Checks a condition before continuing.
  if (selectedType) applyTypeFilter();
  // Performs the next step in the current operation.
  else applySearch();
}
// Loads the next page when the next button is clicked.
// Registers an event handler for the related user interaction.
nextButton.addEventListener("click", () => {
  // Advances the page number before refreshing the Pokémon cards.
  // Performs the next step in the current operation.
  currentPage += 1;
  // Renders the newly selected page of Pokémon.
  // Performs the next step in the current operation.
  renderPage();
  // Returns the visitor to the top of the listing.
  // Performs the next step in the current operation.
  window.scrollTo({ top: 0, behavior: "smooth" });
});
// Loads the previous page when the previous button is clicked.
// Registers an event handler for the related user interaction.
prevButton.addEventListener("click", () => {
  // Moves back one page before refreshing the Pokémon cards.
  // Performs the next step in the current operation.
  currentPage -= 1;
  // Renders the previously selected page of Pokémon.
  // Performs the next step in the current operation.
  renderPage();
  // Returns the visitor to the top of the listing.
  // Performs the next step in the current operation.
  window.scrollTo({ top: 0, behavior: "smooth" });
});
// Applies the search whenever the user changes the search text.
// Registers an event handler for the related user interaction.
searchInput.addEventListener("input", handleSearch);
// Applies the selected type filter when the dropdown changes.
// Registers an event handler for the related user interaction.
typeFilter.addEventListener("change", applyTypeFilter);
// Reorders the current results when the sorting option changes.
// Registers an event handler for the related user interaction.
sortFilter.addEventListener("change", () => {
  // Applies the selected sorting rule to the filtered Pokémon.
  // Performs the next step in the current operation.
  sortResults();
  // Resets pagination so the sorted results start on page one.
  // Performs the next step in the current operation.
  currentPage = 1;
  // Refreshes the card grid with the new order.
  // Performs the next step in the current operation.
  renderPage();
});
// Supports the slash keyboard shortcut to focus the search box.
// Registers an event handler for the related user interaction.
document.addEventListener("keydown", event => {
  // Uses the slash key as a shortcut when another input is not active.
  // Checks a condition before continuing.
  if (event.key === "/" && document.activeElement.tagName !== "INPUT") {
    // Prevents the slash character from being entered elsewhere on the page.
    // Performs the next step in the current operation.
    event.preventDefault();
    // Moves keyboard focus to the Pokémon search field.
    // Performs the next step in the current operation.
    searchInput.focus();
    }
});
// Starts loading the Pokémon types and name index when the page opens.
// Declares an asynchronous operation that may wait for API data.
async function initializeApp() {
  // Starts a protected block so errors can be handled safely.
  try {
    // Waits for the asynchronous operation to finish.
    await Promise.all([loadTypes(), loadPokemonIndex()]);
  // Performs the next step in the current operation.
  } catch (error) {
    // Performs the next step in the current operation.
    showStatus("Could not connect to PokéAPI. Refresh the page to try again.");
    // Performs the next step in the current operation.
    console.error(error);
    }
}
// Initializes the home page.
// Performs the next step in the current operation.
initializeApp();
