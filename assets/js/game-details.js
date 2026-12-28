// Uses PokéAPI to retrieve game version, version-group, and generation records.
const API_URL = "https://pokeapi.co/api/v2";
const gameDetail = document.getElementById("gameDetail");
const gameDetailStatus = document.getElementById("gameDetailStatus");
const gameParams = new URLSearchParams(window.location.search);
const gameIdentifier = gameParams.get("version");
const returnUrl = gameParams.get("return");
const backLink = document.querySelector(".back-link");

// Keeps the Pokémon details page as the return destination when opened from a Pokémon profile.
if (returnUrl) {
  try {
    const parsedReturnUrl = new URL(returnUrl, window.location.href);
    if (parsedReturnUrl.origin === window.location.origin && parsedReturnUrl.pathname.endsWith("/details.html")) {
      backLink.href = parsedReturnUrl.href;
      backLink.textContent = "← Back to Pokémon details";
    }
  } catch (error) {
    // Uses the default games link if the supplied return URL is invalid.
  }
}

// Retrieves a JSON resource and reports unsuccessful API responses.
async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`PokéAPI request failed (${response.status})`);
  return response.json();
}

// Converts API slugs into readable labels.
function titleCase(value = "") {
  return value.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

// Escapes API-provided values before inserting them into HTML.
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
}

// Formats a localized name when one is available, falling back to the API slug.
function localizedName(names, fallback) {
  const englishName = names?.find(entry => entry.language?.name === "en");
  return englishName?.name || titleCase(fallback);
}

// Builds the same metadata tiles used throughout the Pokédex detail pages.
function metadataItem(label, value) {
  return `<div class="metadata-item"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value ?? "Not listed")}</strong></div>`;
}

// Creates name tags for related resources.
function resourceTags(items, labelProperty = "name") {
  if (!items?.length) return '<p class="flavor-text">No related resources are listed.</p>';
  return `<div class="tag-cloud">${items.map(item => `<span class="info-tag">${escapeHTML(titleCase(item[labelProperty] || item.name))}</span>`).join("")}</div>`;
}

// Links each entry to this site's detail page; the return address brings visitors back to this game.
function resourceLinks(items, page, parameter, valueFrom = item => item.name) {
  if (!items?.length) return '<p class="flavor-text">No related resources are listed.</p>';
  return `<div class="tag-cloud">${items.map(item => {
    const query = new URLSearchParams({ [parameter]: valueFrom(item), return: window.location.href });
    return `<a class="info-tag" href="${escapeHTML(`${page}?${query}`)}">${escapeHTML(titleCase(item.name))}</a>`;
  }).join("")}</div>`;
}

// A species ID is also the ID of its default Pokémon; some species names are not Pokémon names.
function resourceId(item) {
  return item.url.split("/").filter(Boolean).pop();
}

// Builds the complete game version profile from all related data exposed by PokéAPI.
function renderGame(version, versionGroup, generation) {
  const versionName = localizedName(version.names, version.name);
  const groupName = titleCase(versionGroup.name);
  const generationName = localizedName(generation.names, generation.name);
  const generationNumber = generation.name.replace("generation-", "").toUpperCase();
  const mainRegion = generation.main_region ? titleCase(generation.main_region.name) : "Not listed";
  // Combine every region associated with the version group and always include the generation's main region.
  // PokéAPI resources are deduplicated by URL (with the slug as a fallback).
  const regions = [...(versionGroup.regions || [])];
  if (generation.main_region) regions.push(generation.main_region);
  const allRegions = [...new Map(regions.map(region => [region.url || region.name, region])).values()];
  const regionTags = allRegions.length
    ? `<div class="tag-cloud">${allRegions.map(region => {
        const isMainRegion = generation.main_region && region.name === generation.main_region.name;
        const label = `${titleCase(region.name)}${isMainRegion ? " (Main region)" : ""}`;
        const gamesUrl = `games.html?region=${encodeURIComponent(region.name)}#gameExplorer`;
        return `<a class="info-tag region-location-link" href="${escapeHTML(gamesUrl)}">${escapeHTML(label)}<span aria-hidden="true"> →</span></a>`;
      }).join("")}</div>`
    : '<p class="flavor-text">No regions are listed for this game.</p>';
  const detailReturn = new URLSearchParams(window.location.search).get("return");
  const pokemonLink = `games.html?version=${encodeURIComponent(version.name)}`;

  gameDetail.innerHTML = `
    <section class="detail-hero">
      <div class="detail-art"><div class="game-version-mark"><span>POKÉMON</span><strong>${escapeHTML(versionName)}</strong><small>${escapeHTML(generationNumber)}</small></div></div>
      <div>
        <p class="detail-number">GAME VERSION · ${escapeHTML(version.id)}</p>
        <h1 class="detail-title">${escapeHTML(versionName)}</h1>
        <p class="flavor-text">Explore the version record and the generation and version group connected to this game in PokéAPI.</p>
        <div class="quick-facts">
          <div class="fact-box"><span>Generation</span><strong>${escapeHTML(generationNumber)}</strong></div>
          <div class="fact-box"><span>Version group</span><strong>${escapeHTML(groupName)}</strong></div>
          <div class="fact-box"><span>Main region</span><strong>${escapeHTML(mainRegion)}</strong></div>
        </div>
        <a class="hero-button" href="${pokemonLink}">View Pokémon in this game <span aria-hidden="true">→</span></a>
      </div>
    </section>
    <section class="detail-sections">
      <article class="info-panel"><h3>Game Version Information</h3><div class="metadata-list">
        ${metadataItem("Name", versionName)}${metadataItem("API identifier", version.name)}${metadataItem("Version ID", version.id)}${metadataItem("Version group", groupName)}${metadataItem("Version group ID", versionGroup.id)}${metadataItem("Generation", generationName)}${metadataItem("Generation ID", generation.id)}
      </div></article>
      <article class="info-panel"><h3>Version Group</h3><div class="metadata-list">${metadataItem("Name", groupName)}${metadataItem("ID", versionGroup.id)}${metadataItem("Generation", generationName)}${metadataItem("Move learn methods", versionGroup.move_learn_methods.length)}${metadataItem("Pokédexes", versionGroup.pokedexes.length)}${metadataItem("Regions", allRegions.length)}${metadataItem("Versions", versionGroup.versions.length)}</div><h3 style="margin-top:24px">Versions in this Group</h3>${resourceLinks(versionGroup.versions, "game-details.html", "version")}</article>
      <article class="info-panel"><h3>Generation Information</h3><div class="metadata-list">${metadataItem("Generation", generationName)}${metadataItem("API identifier", generation.name)}${metadataItem("Generation ID", generation.id)}${metadataItem("Main region", mainRegion)}${metadataItem("Abilities", generation.abilities.length)}${metadataItem("Moves", generation.moves.length)}${metadataItem("Pokémon species", generation.pokemon_species.length)}${metadataItem("Types", generation.types.length)}${metadataItem("Version groups", generation.version_groups.length)}</div></article>
      <article class="info-panel"><h3>Regions (${allRegions.length})</h3><p class="flavor-text">All regions associated with this game, including its main region.</p>${regionTags}</article>
      <article class="info-panel"><h3>Move Learn Methods</h3>${resourceTags(versionGroup.move_learn_methods)}</article>
      <article class="info-panel"><h3>Generation Pokémon Species (${generation.pokemon_species.length})</h3>${resourceLinks(generation.pokemon_species, "details.html", "id", resourceId)}</article>
      <article class="info-panel"><h3>Generation Abilities (${generation.abilities.length})</h3>${resourceLinks(generation.abilities, "ability-details.html", "ability")}</article>
      <article class="info-panel"><h3>Generation Moves (${generation.moves.length})</h3>${resourceLinks(generation.moves, "move-details.html", "move")}</article>
      <article class="info-panel"><h3>Generation Types (${generation.types.length})</h3>${resourceTags(generation.types)}</article>
      <article class="info-panel"><h3>All Version Groups in Generation (${generation.version_groups.length})</h3>${resourceTags(generation.version_groups)}</article>
    </section>`;
  document.title = `${versionName} | Game Details | Pokédex`;
}

// Loads the selected version and all related resources available through its group and generation.
async function initializeGameDetails() {
  if (!gameIdentifier) {
    gameDetailStatus.textContent = "No game version was selected. Open a Pokémon profile and choose one of its game appearances.";
    window.dispatchEvent(new Event("page-data-ready"));
    return;
  }
  try {
    const version = await fetchJSON(`${API_URL}/version/${encodeURIComponent(gameIdentifier.toLowerCase())}`);
    const versionGroup = await fetchJSON(version.version_group.url);
    const generation = await fetchJSON(versionGroup.generation.url);
    renderGame(version, versionGroup, generation);
    gameDetailStatus.classList.add("hidden");
  } catch (error) {
    gameDetailStatus.textContent = "Unable to load this game version. Check the version name or try again later.";
    console.error(error);
  } finally {
    window.dispatchEvent(new Event("page-data-ready"));
  }
}

initializeGameDetails();
