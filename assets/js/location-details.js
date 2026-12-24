// Detailed PokéAPI location explorer.
const API_BASE = "https://pokeapi.co/api/v2";
const ENCOUNTERS_PAGE_SIZE = 5;
const areaEncountersMap = new Map();
const titleElement = document.getElementById("locationDetailTitle");
const subtitleElement = document.getElementById("locationDetailSubtitle");
const statusElement = document.getElementById("locationDetailStatus");
const contentElement = document.getElementById("locationDetailContent");
const locationDetailParams = new URLSearchParams(window.location.search);
const locationId = locationDetailParams.get("id");
const returnUrl = locationDetailParams.get("return");
const backToLocationsLink = document.querySelector(".back-link");

// Return to the exact locations explorer state when the visitor came from it.
if (backToLocationsLink && returnUrl) {
  try {
    const parsedReturnUrl = new URL(returnUrl, window.location.href);
    if (parsedReturnUrl.origin === window.location.origin && parsedReturnUrl.pathname.endsWith("/locations.html")) {
      backToLocationsLink.href = parsedReturnUrl.href;
    } else if (parsedReturnUrl.origin === window.location.origin && parsedReturnUrl.pathname.endsWith("/details.html")) {
      backToLocationsLink.href = parsedReturnUrl.href;
      backToLocationsLink.textContent = "← Back to Pokémon details";
    }
  } catch (error) {
    console.warn("Could not restore the previous locations explorer URL.", error);
  }
}

function titleCase(value = "") {
  return value.split("-").map(word => word ? word[0].toUpperCase() + word.slice(1) : "").join(" ");
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function getEnglishName(names = []) {
  return names.find(item => item.language?.name === "en")?.name || "";
}
async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`PokéAPI request failed (${response.status}): ${url}`);
  return response.json();
}
async function mapLimit(items, limit, callback) {
  const output = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      output[index] = await callback(items[index], index);
    }
  }));
  return output;
}
function metadata(label, value) {
  if (value === null || value === undefined || value === "") return "";
  return `<div class="metadata-item"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong></div>`;
}
function tagList(items, getLabel = item => item.name) {
  if (!items?.length) return '<p class="flavor-text">No information listed by PokéAPI.</p>';
  return `<div class="tag-cloud">${items.map(item => `<span class="info-tag">${escapeHTML(getLabel(item))}</span>`).join("")}</div>`;
}
function renderRegionLocationLinks(locations, currentLocationName) {
  const otherLocations = (locations || [])
    .filter(item => item.name !== currentLocationName)
    .slice(0, 50);

  if (!otherLocations.length) return '<p class="flavor-text">No other locations are listed in this region.</p>';

  return `<div class="tag-cloud">${otherLocations.map(item => {
    const id = item.url?.match(/\/location\/(\d+)\/?$/)?.[1];
    const label = escapeHTML(titleCase(item.name));
    if (!id) return `<span class="info-tag">${label}</span>`;

    const detailsUrl = new URL("location-details.html", window.location.href);
    detailsUrl.searchParams.set("id", id);
    if (returnUrl) detailsUrl.searchParams.set("return", returnUrl);
    return `<a class="info-tag region-location-link" href="${escapeHTML(detailsUrl.href)}">${label}<span aria-hidden="true"> ↗</span></a>`;
  }).join("")}</div>`;
}
function renderEncounterCard(entry) {
  // PokéAPI location records do not include location artwork. Use the
  // Pokémon resource ID to show its matching sprite in the encounter list.
  const pokemonId = entry.pokemon?.url?.match(/\/pokemon\/(\d+)\/?$/)?.[1];
  const spriteUrl = pokemonId
    ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pokemonId}.png`
    : "";
  const versions = (entry.version_details || []).map(version => {
    const methods = (version.encounter_details || []).map(detail => {
      const conditions = (detail.condition_values || []).map(value => titleCase(value.name)).join(", ");
      return `${titleCase(detail.method?.name || "Encounter")}: ${detail.chance}%${conditions ? ` (${conditions})` : ""}`;
    }).join("; ");
    return `<div class="encounter-version"><strong>${escapeHTML(titleCase(version.version?.name || "Unknown version"))}</strong><span>Max chance: ${escapeHTML(version.max_chance)}%</span><p>${escapeHTML(methods || "Encounter details not listed")}</p></div>`;
  }).join("");
  return `<article class="pokemon-encounter">
    <div class="pokemon-encounter-heading">
      ${spriteUrl ? `<img class="pokemon-encounter-sprite" src="${spriteUrl}" alt="${escapeHTML(titleCase(entry.pokemon.name))}" loading="lazy" onerror="this.hidden=true">` : ""}
      <a href="details.html?id=${encodeURIComponent(entry.pokemon.name)}">${escapeHTML(titleCase(entry.pokemon.name))}</a>
    </div>
    <div class="encounter-version-list">${versions || '<span class="flavor-text">No version details listed.</span>'}</div>
  </article>`;
}
function renderArea(area) {
  const encounterMethods = (area.encounter_method_rates || []).map(entry => {
    const method = titleCase(entry.encounter_method?.name || "Unknown method");
    const versions = (entry.version_details || []).map(item => `${titleCase(item.version?.name || "Unknown version")}: ${item.rate}%`).join(" · ");
    return `<div class="metadata-item"><span>${escapeHTML(method)}</span><strong>${escapeHTML(versions || "No rate listed")}</strong></div>`;
  }).join("");
  const allEncounters = area.pokemon_encounters || [];
  const initialEncounters = allEncounters.slice(0, ENCOUNTERS_PAGE_SIZE);
  const encounters = initialEncounters.map(renderEncounterCard).join("");
  const hasMoreEncounters = allEncounters.length > ENCOUNTERS_PAGE_SIZE;
  if (hasMoreEncounters) {
    areaEncountersMap.set(String(area.id), {
      encounters: allEncounters,
      visibleCount: initialEncounters.length
    });
  }
  const showMoreControls = hasMoreEncounters
    ? `<div class="pokemon-encounter-actions" data-area-id="${area.id}">
        <p class="pokemon-encounter-progress">Showing ${initialEncounters.length} of ${allEncounters.length} Pokémon</p>
        <button type="button" class="button button-secondary show-more-encounters" data-area-id="${area.id}">Show more</button>
      </div>`
    : "";
  return `<article class="info-panel location-area-panel"><div class="location-area-detail-top"><div><p class="eyebrow">LOCATION AREA #${area.id}</p><h3>${escapeHTML(titleCase(area.name))}</h3></div><span class="count-pill">Game index ${escapeHTML(area.game_index ?? "—")}</span></div>
    <h4>Encounter methods & rates</h4><div class="metadata-list">${encounterMethods || '<p class="flavor-text">No encounter method rates listed.</p>'}</div>
    <h4>Pokémon encounters (${allEncounters.length})</h4><div class="pokemon-encounter-list">${encounters || '<p class="flavor-text">No Pokémon encounters listed for this area.</p>'}</div>${showMoreControls}
    <a class="location-api-link" href="${API_BASE}/location-area/${area.id}/" target="_blank" rel="noopener">View area API record ↗</a></article>`;
}
function renderLocation(location, region, areas) {
  areaEncountersMap.clear();
  const generationTags = (location.game_indices || []).map(item => ({name: item.generation ? `Generation ${item.generation.name.replace("generation-", "").toUpperCase()}` : "Unknown generation"}));
  const regionName = getEnglishName(region?.names) || titleCase(region?.name || location.region?.name || "Unknown region");
  const names = getEnglishName(location.names);
  titleElement.textContent = titleCase(location.name);
  document.title = `${titleCase(location.name)} | Pokédex Locations`;
  subtitleElement.textContent = names && names.toLowerCase() !== location.name ? names : `Explore ${titleCase(location.name)} in ${regionName}.`;
  const areaCount = location.areas?.length || 0;
  const pokemonCount = areas.reduce((sum, area) => sum + (area.pokemon_encounters?.length || 0), 0);
  const regionLocations = region?.locations || [];
  contentElement.innerHTML = `
    <section class="location-detail-hero">
      <div class="location-detail-symbol" aria-hidden="true">⌖</div>
      <div><p class="eyebrow">LOCATION #${location.id}</p><h2>${escapeHTML(titleCase(location.name))}</h2><p>${escapeHTML(regionName)} Region</p><p class="location-image-note">PokéAPI does not provide location artwork. Pokémon sprites are shown below for species encountered in this place.</p></div>
    </section>
    <section class="location-detail-stats">
      <div class="fact-box"><span>Location ID</span><strong>${location.id}</strong></div>
      <div class="fact-box"><span>Areas</span><strong>${areaCount}</strong></div>
      <div class="fact-box"><span>Pokémon listed</span><strong>${pokemonCount}</strong></div>
      <div class="fact-box"><span>Region locations</span><strong>${regionLocations.length || "—"}</strong></div>
    </section>
    <section class="detail-sections location-detail-sections">
      <article class="info-panel"><h3>Location information</h3><div class="metadata-list">
        ${metadata("Name", titleCase(location.name))}${metadata("Localized name", names)}${metadata("Location ID", location.id)}${metadata("Region", regionName)}${metadata("Region ID", region?.id)}${metadata("Areas", areaCount)}
      </div><h4>Game generations</h4>${tagList(generationTags)}<p class="flavor-text">PokéAPI's location game indices identify generations, not individual game editions.</p></article>
      <article class="info-panel"><h3>Region information</h3><div class="metadata-list">${metadata("Region", regionName)}${metadata("Region ID", region?.id)}${metadata("Locations in region", regionLocations.length)}</div><h4>Other locations in this region</h4>${renderRegionLocationLinks(regionLocations, location.name)}</article>
    </section>
    <section class="location-detail-areas"><div class="results-heading"><div><p class="eyebrow">EXPLORE THIS PLACE</p><h2>Areas <span class="count-pill">${areaCount}</span></h2></div></div><div class="location-area-detail-grid">${areas.map(renderArea).join("") || '<p class="status-message">No areas are listed for this location.</p>'}</div></section>
    <div class="location-detail-api-links"><a class="location-api-link" href="${API_BASE}/location/${location.id}/" target="_blank" rel="noopener">View location API record ↗</a>${region ? `<a class="location-api-link" href="${API_BASE}/region/${region.id}/" target="_blank" rel="noopener">View region API record ↗</a>` : ""}</div>`;
}
async function initializeLocationDetails() {
  try {
    if (!locationId || !/^\d+$/.test(locationId)) throw new Error("No valid location ID was provided.");
    const location = await fetchJSON(`${API_BASE}/location/${locationId}/`);
    const [region, areas] = await Promise.all([
      location.region?.url ? fetchJSON(location.region.url) : Promise.resolve(null),
      mapLimit(location.areas || [], 3, async resource => {
        try { return await fetchJSON(resource.url); }
        catch (error) { console.warn(`Could not load area ${resource.name}`, error); return null; }
      })
    ]);
    renderLocation(location, region, areas.filter(Boolean));
    statusElement.classList.add("hidden");
  } catch (error) {
    titleElement.textContent = "Location unavailable";
    statusElement.textContent = "Could not load this location. Return to the locations explorer and choose another place.";
    console.error("Location details request failed:", error);
  } finally {
    window.dispatchEvent(new Event("page-data-ready"));
  }
}
contentElement.addEventListener("click", event => {
  const button = event.target.closest(".show-more-encounters");
  if (!button) return;

  const areaId = button.dataset.areaId;
  const state = areaEncountersMap.get(areaId);
  if (!state) return;

  const areaPanel = button.closest(".location-area-panel");
  const list = areaPanel?.querySelector(".pokemon-encounter-list");
  const actions = button.closest(".pokemon-encounter-actions");
  if (!list || !actions) return;

  const nextCount = Math.min(state.encounters.length, state.visibleCount + ENCOUNTERS_PAGE_SIZE);
  const nextBatch = state.encounters.slice(state.visibleCount, nextCount);
  list.insertAdjacentHTML("beforeend", nextBatch.map(renderEncounterCard).join(""));
  state.visibleCount = nextCount;

  const progress = actions.querySelector(".pokemon-encounter-progress");
  if (state.visibleCount >= state.encounters.length) {
    if (progress) progress.textContent = `Showing all ${state.encounters.length} Pokémon`;
    button.remove();
  } else if (progress) {
    progress.textContent = `Showing ${state.visibleCount} of ${state.encounters.length} Pokémon`;
  }
});

initializeLocationDetails();
