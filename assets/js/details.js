// Stores the PokéAPI root URL used by the detail page.
// Defines or stores a value used by the application.
const API_URL = "https://pokeapi.co/api/v2";
// Gets the detail page status element from the HTML document.
// Defines or stores a value used by the application.
const detailStatus = document.getElementById("detailStatus");
// Gets the container that receives the Pokémon detail interface.
// Defines or stores a value used by the application.
const pokemonDetail = document.getElementById("pokemonDetail");
// Reads the Pokémon identifier or name from the page URL.
// Defines or stores a value used by the application.
const pokemonIdentifier = new URLSearchParams(window.location.search).get("id");
// Restores the listing URL that opened this detail page when its back link is used.
const returnUrlParameter = new URLSearchParams(window.location.search).get("return");
const detailBackLink = document.querySelector(".back-link");
if (returnUrlParameter) {
  try {
    const returnUrl = new URL(returnUrlParameter, window.location.href);
    const listingPages = {
      "index.html": "Pokémon",
      "games.html": "By game",
      "evolutions.html": "Evolutions",
      "legendary.html": "Legendary & Mythical"
    };
    const pageName = Object.entries(listingPages).find(([page]) =>
      new URL(page, window.location.href).pathname === returnUrl.pathname
    )?.[1];
    if (returnUrl.origin === window.location.origin && pageName) {
      detailBackLink.href = returnUrl.href;
      detailBackLink.textContent = `← Back to ${pageName}`;
    }
  } catch (error) {
    // Keeps the normal Pokédex return link if the supplied return URL is invalid.
  }
}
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
// Converts API names into readable title text.
// Declares a reusable function for this part of the application.
function titleCase(value = "") {
  // Returns the calculated or prepared result to the caller.
  return value.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}
// Escapes special HTML characters before inserting API-provided text into the page.
// Declares a reusable function for this part of the application.
function escapeHTML(value = "") {
  // Returns the calculated or prepared result to the caller.
  return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
}
// Builds a colored type badge for a Pokémon type.
// Declares a reusable function for this part of the application.
function typeBadge(typeName) {
  // Returns the calculated or prepared result to the caller.
  return `<span class="type-badge type-${escapeHTML(typeName)}">${escapeHTML(typeName)}</span>`;
}
// Finds the English flavor-text entry from a Pokémon species response.
// Declares a reusable function for this part of the application.
function getEnglishFlavor(species) {
  // Defines or stores a value used by the application.
  const entry = species.flavor_text_entries?.find(item => item.language.name === "en");
  // Returns the calculated or prepared result to the caller.
  return entry ? entry.flavor_text.replace(/[\n\f]/g, " ").replace(/\s+/g, " ") : "No English Pokédex description is available.";
}
// Creates a reusable metadata tile.
// Declares a reusable function for this part of the application.
function metadataItem(label, value) {
  // Returns the calculated or prepared result to the caller.
  return `<div class="metadata-item"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value ?? "Unknown")}</strong></div>`;
}
// Builds the base-stat rows and visual progress bars.
// Declares a reusable function for this part of the application.
function buildStats(stats) {
  // Returns the calculated or prepared result to the caller.
  return stats.map(item => {
    // Defines or stores a value used by the application.
    const value = item.base_stat;
    // Defines or stores a value used by the application.
    const percentage = Math.min(100, (value / 255) * 100);
    // Returns the calculated or prepared result to the caller.
    return `<div class="stat-row"><span>${escapeHTML(item.stat.name.replace("-", " "))}</span><strong>${value}</strong><div class="stat-track"><div class="stat-fill" style="width:${percentage}%"></div></div></div>`;
  // Performs the next step in the current operation.
  }).join("");
}
// Collects available sprite images from the nested sprite response.
// Declares a reusable function for this part of the application.
function collectSprites(sprites) {
  // Defines or stores a value used by the application.
  const spriteList = [];
  // Defines or stores a value used by the application.
  const addSprite = (label, url) => { if (url && !spriteList.some(item => item.url === url)) spriteList.push({ label, url }); };
  // Performs the next step in the current operation.
  addSprite("Front default", sprites.front_default);
  // Performs the next step in the current operation.
  addSprite("Front shiny", sprites.front_shiny);
  // Performs the next step in the current operation.
  addSprite("Back default", sprites.back_default);
  // Performs the next step in the current operation.
  addSprite("Back shiny", sprites.back_shiny);
  // Performs the next step in the current operation.
  addSprite("Official artwork", sprites.other?.["official-artwork"]?.front_default);
  // Performs the next step in the current operation.
  addSprite("Dream World", sprites.other?.dream_world?.front_default);
  // Performs the next step in the current operation.
  addSprite("Home", sprites.other?.home?.front_default);
  // Performs the next step in the current operation.
  addSprite("Showdown", sprites.other?.showdown?.front_default);
  // Returns the calculated or prepared result to the caller.
  return spriteList;
}
// Creates a tag cloud from a list of API resource objects.
// Declares a reusable function for this part of the application.
function buildTagCloud(items, getName) {
  // Checks a condition before continuing.
  if (!items?.length) return '<p class="flavor-text">No data available.</p>';
  // Returns the calculated or prepared result to the caller.
  return `<div class="tag-cloud">${items.map(item => `<span class="info-tag">${escapeHTML(getName(item))}</span>`).join("")}</div>`;
}
// Creates linked Pokémon names only when this species has an evolution family.
function buildEvolutionFamily(names) {
  if (names.length <= 1) return "";
  const links = names.map(name => `<a class="info-tag evolution-link" href="details.html?id=${encodeURIComponent(name)}" aria-label="View ${escapeHTML(titleCase(name))} details">${escapeHTML(titleCase(name))}</a>`).join("");
  return `<h3 style="margin-top:24px">Evolution Family</h3><div class="tag-cloud">${links}</div>`;
}
// Builds the full Pokémon detail page using Pokémon and species endpoints.
// Declares a reusable function for this part of the application.
function renderDetails(pokemon, species, evolution) {
  // Defines or stores a value used by the application.
  const artwork = pokemon.sprites.other?.["official-artwork"]?.front_default || pokemon.sprites.front_default || "";
  // Defines or stores a value used by the application.
  const types = pokemon.types.map(item => typeBadge(item.type.name)).join("");
  // Defines or stores a value used by the application.
  const abilities = buildTagCloud(pokemon.abilities, item => `${item.ability.name}${item.is_hidden ? " (Hidden)" : ""}`);
  // Defines or stores a value used by the application.
  const moves = buildTagCloud(pokemon.moves.slice(0, 60), item => item.move.name);
  // Defines or stores a value used by the application.
  const games = pokemon.game_indices.length
    ? `<div class="tag-cloud">${pokemon.game_indices.map(item => `<a class="info-tag evolution-link" href="game-details.html?version=${encodeURIComponent(item.version.name)}&amp;return=${encodeURIComponent(`details.html?id=${pokemon.id}`)}">${escapeHTML(titleCase(item.version.name))} →</a>`).join("")}</div>`
    : '<p class="flavor-text">No game appearances are listed.</p>';
  // Defines or stores a value used by the application.
  const heldItems = pokemon.held_items.map(item => item.item.name);
  // Defines or stores a value used by the application.
  const eggGroups = species.egg_groups.map(item => item.name);
  // Defines or stores a value used by the application.
  const sprites = collectSprites(pokemon.sprites);
  // Defines or stores a value used by the application.
  const evolutionNames = [];
  // Defines or stores a value used by the application.
  const walkEvolution = node => { evolutionNames.push(node.species.name); node.evolves_to.forEach(walkEvolution); };
  // Performs the next step in the current operation.
  walkEvolution(evolution.chain);
  // Defines or stores a value used by the application.
  const gender = species.gender_rate === -1 ? "Genderless" : `${species.gender_rate * 12.5}% female`;
  // Defines or stores a value used by the application.
  const facts = `<div class="quick-facts"><div class="fact-box"><span>Height</span><strong>${(pokemon.height / 10).toFixed(1)} m</strong></div><div class="fact-box"><span>Weight</span><strong>${(pokemon.weight / 10).toFixed(1)} kg</strong></div><div class="fact-box"><span>Base XP</span><strong>${pokemon.base_experience ?? "—"}</strong></div></div>`;
  // Defines or stores a value used by the application.
  const cry = pokemon.cries?.latest || pokemon.cries?.legacy;
  // Defines or stores a value used by the application.
  const cryPlayer = cry ? `<audio class="cries-audio" controls preload="none" src="${cry}">Your browser does not support audio playback.</audio>` : '<p class="flavor-text">No cry recording available.</p>';
  // Performs the next step in the current operation.
  pokemonDetail.innerHTML = `<section class="detail-hero"><div class="detail-art"><img src="${artwork}" alt="${escapeHTML(pokemon.name)} official artwork"></div><div><p class="detail-number">NATIONAL DEX #${String(pokemon.id).padStart(4, "0")}</p><h1 class="detail-title">${escapeHTML(pokemon.name)}</h1><div class="type-list">${types}</div><p class="flavor-text">${escapeHTML(getEnglishFlavor(species))}</p>${facts}</div></section><section class="detail-sections"><article class="info-panel"><h3>Base Stats</h3>${buildStats(pokemon.stats)}<div class="metadata-list">${metadataItem("Total base stats", pokemon.stats.reduce((sum, item) => sum + item.base_stat, 0))}</div></article><article class="info-panel"><h3>Abilities</h3>${abilities}<h3 style="margin-top:24px">Physical & Species Data</h3><div class="metadata-list">${metadataItem("Species", species.name)}${metadataItem("Shape", species.shape?.name)}${metadataItem("Color", species.color?.name)}${metadataItem("Habitat", species.habitat?.name)}${metadataItem("Growth rate", species.growth_rate?.name)}${metadataItem("Gender", gender)}${metadataItem("Capture rate", species.capture_rate)}${metadataItem("Base happiness", species.base_happiness)}${metadataItem("Hatch counter", species.hatch_counter)}${metadataItem("Order", pokemon.order)}${metadataItem("Default form", pokemon.is_default)}${metadataItem("Baby", species.is_baby)}${metadataItem("Legendary", species.is_legendary)}${metadataItem("Mythical", species.is_mythical)}</div></article><article class="info-panel"><h3>Training & Breeding</h3><div class="metadata-list">${metadataItem("Base experience", pokemon.base_experience)}${metadataItem("Egg groups", eggGroups.join(", "))}${metadataItem("Effort values", pokemon.stats.filter(item => item.effort > 0).map(item => `${item.stat.name}: ${item.effort}`).join(", ") || "None")}${metadataItem("Held items", heldItems.join(", ") || "None")}</div>${buildEvolutionFamily(evolutionNames)}</article><article class="info-panel"><h3>Pokémon Cries</h3>${cryPlayer}<h3 style="margin-top:24px">Game Appearances</h3>${games}</article><article class="info-panel"><h3>Moves (${pokemon.moves.length})</h3>${moves}<p class="flavor-text">Showing up to 60 moves. Move details are available from the PokéAPI move endpoint.</p></article><article class="info-panel"><h3>Forms & Types History</h3>${buildTagCloud(pokemon.forms, item => item.name)}<h3 style="margin-top:20px">Past Types</h3>${buildTagCloud(pokemon.past_types.flatMap(entry => entry.types), item => item.type.name)}</article><article class="info-panel"><h3>Sprites & Artwork</h3><div class="sprite-gallery">${sprites.map(sprite => `<div class="sprite-tile"><img src="${sprite.url}" alt="${escapeHTML(sprite.label)}" loading="lazy"><span>${escapeHTML(sprite.label)}</span></div>`).join("")}</div></article><article class="info-panel"><h3>Pokémon API Record</h3><div class="metadata-list">${metadataItem("ID", pokemon.id)}${metadataItem("Name", pokemon.name)}${metadataItem("Species URL", species.name)}${metadataItem("Location encounters", pokemon.location_area_encounters ? "Available" : "Not listed")}${metadataItem("Past abilities", pokemon.past_abilities.length)}${metadataItem("Past stats", pokemon.past_stats.length)}${metadataItem("Game indices", pokemon.game_indices.length)}${metadataItem("Move count", pokemon.moves.length)}</div></article></section>`;
}
// Loads the Pokémon, its species information, and its evolution chain.
// Declares an asynchronous operation that may wait for API data.
async function initializeDetails() {
  // Checks a condition before continuing.
  if (!pokemonIdentifier) {
    // Performs the next step in the current operation.
    detailStatus.textContent = "No Pokémon was selected. Return to the Pokédex and choose a Pokémon.";
    // Clears the shared loading screen after showing the missing-selection message.
    window.dispatchEvent(new Event("page-data-ready"));
    // Returns the calculated or prepared result to the caller.
    return;
    }
  // Starts a protected block so errors can be handled safely.
  try {
    // Defines or stores a value used by the application.
    const pokemon = await fetchJSON(`${API_URL}/pokemon/${encodeURIComponent(pokemonIdentifier.toLowerCase())}`);
    // Defines or stores a value used by the application.
    const species = await fetchJSON(pokemon.species.url);
    // Defines or stores a value used by the application.
    const evolution = await fetchJSON(species.evolution_chain.url);
    // Performs the next step in the current operation.
    document.title = `${titleCase(pokemon.name)} | Pokédex`;
    // Performs the next step in the current operation.
    renderDetails(pokemon, species, evolution);
    // Performs the next step in the current operation.
    detailStatus.classList.add("hidden");
  // Performs the next step in the current operation.
  } catch (error) {
    // Performs the next step in the current operation.
    detailStatus.textContent = "Unable to load this Pokémon. Check the name or number and try again.";
    // Performs the next step in the current operation.
    console.error(error);
  } finally {
    // Clears the shared loading screen after details load or an error message is shown.
    window.dispatchEvent(new Event("page-data-ready"));
  }
}
// Starts loading the selected Pokémon when the detail page opens.
// Performs the next step in the current operation.
initializeDetails();
