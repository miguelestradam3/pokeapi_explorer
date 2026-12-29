// PokéAPI resources used by the location explorer.
const API_BASE = "https://pokeapi.co/api/v2";
const VERSION_GROUPS_URL = `${API_BASE}/version-group?limit=1000&offset=0`;
const PAGE_SIZE = 24;
const { titleCase, resourceId, debounce, fetchJSON, mapWithConcurrency, loadWithCache, queryGraphQL, signalPageReady } = window.PokeApiHelper;

const gameSelect = document.getElementById("locationGameSelect");
const searchInput = document.getElementById("locationSearch");
const titleElement = document.getElementById("locationTitle");
const countElement = document.getElementById("locationCount");
const regionLabel = document.getElementById("locationRegionLabel");
const statusElement = document.getElementById("locationStatus");
const locationGrid = document.getElementById("locationGrid");
const pageLabel = document.getElementById("pageLabel");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");

const initialLocationParams = new URLSearchParams(window.location.search);
let pendingSearchQuery = initialLocationParams.get("q") || "";
const restoreScrollPosition = Number(initialLocationParams.get("scroll")) || 0;

const locationCache = new Map();
const regionCache = new Map();
let allLocations = [];
let visibleLocations = [];
let requestSequence = 0;
let currentPage = 1;
let pendingPage = Number.parseInt(initialLocationParams.get("page"), 10) || 1;

const fetchResource = url => fetchJSON(url, { attempts: 4 });

// Loads the lightweight version-group list for the game filter using cached GraphQL with REST fallback.
async function loadGameOptions() {
  let groups = null;
  try {
    groups = await loadWithCache("version_groups_v1", async () => {
      const data = await queryGraphQL(`{
        versiongroup(order_by: {id: asc}) { id name }
      }`);
      return (data.versiongroup || []).map(group => ({
        name: group.name,
        url: `${API_BASE}/version-group/${group.id}/`
      }));
    });
  } catch (graphqlError) {
    console.warn("Falling back to PokéAPI REST version groups:", graphqlError);
  }

  if (!groups) {
    const data = await fetchResource(VERSION_GROUPS_URL);
    groups = (data.results || []).slice().sort((a, b) => resourceId(a.url) - resourceId(b.url));
  }

  gameSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a game version...";
  gameSelect.appendChild(placeholder);

  groups.forEach(group => {
    const option = document.createElement("option");
    option.value = group.url;
    option.textContent = titleCase(group.name);
    gameSelect.appendChild(option);
  });

  gameSelect.disabled = false;
  return groups;
}

async function getCachedSessionResource(cacheMap, url) {
  if (!cacheMap.has(url)) {
    const request = fetchResource(url).catch(error => {
      cacheMap.delete(url);
      throw error;
    });
    cacheMap.set(url, request);
  }
  return cacheMap.get(url);
}

// Loads all locations for a version group in one cached GraphQL request.
async function loadLocationsFromGraphQL(versionGroupId) {
  if (!versionGroupId) throw new Error("GraphQL location lookup unavailable.");

  return loadWithCache(`locations_vg_v1:${versionGroupId}`, async () => {
    const data = await queryGraphQL(
      `query($vgId: Int!) {
        versiongroup(where: {id: {_eq: $vgId}}) {
          id
          name
          generation { name }
          versiongroupregions {
            region {
              name
              locations(order_by: {name: asc}) {
                id
                name
                locationareas(order_by: {id: asc}) { name }
                locationgameindices { generation { name } }
              }
            }
          }
        }
      }`,
      { vgId: Number(versionGroupId) }
    );

    const versionGroup = data.versiongroup?.[0];
    if (!versionGroup) throw new Error(`Version group ${versionGroupId} not found.`);

    const generationName = versionGroup.generation?.name || "";
    const regions = (versionGroup.versiongroupregions || []).map(entry => entry.region).filter(Boolean);

    const locationMap = new Map();
    regions.forEach(region => {
      (region.locations || []).forEach(location => {
        const matchesGen = (location.locationgameindices || []).some(
          index => index.generation?.name === generationName
        );
        if (!matchesGen || locationMap.has(location.id)) return;
        locationMap.set(location.id, {
          id: location.id,
          name: location.name,
          regionName: region.name,
          areas: (location.locationareas || []).map(area => ({ name: area.name }))
        });
      });
    });

    const locations = [...locationMap.values()].sort((a, b) => a.name.localeCompare(b.name));
    return {
      versionGroupName: versionGroup.name,
      regionNames: regions.map(region => region.name),
      locations
    };
  });
}

// Fallback REST loader for regions and location details when GraphQL is unavailable.
async function loadLocationsFromREST(versionGroupUrl, sequence) {
  const versionGroup = await fetchResource(versionGroupUrl);
  if (sequence !== requestSequence) return null;

  const generationName = versionGroup.generation.name;
  const regionResources = versionGroup.regions || [];
  const regions = await mapWithConcurrency(regionResources, 5, region => getCachedSessionResource(regionCache, region.url));
  if (sequence !== requestSequence) return null;

  const locationMap = new Map();
  regions.forEach(region => {
    (region.locations || []).forEach(location => {
      locationMap.set(location.url, {
        ...location,
        regionName: region.name,
        regionUrl: region.url
      });
    });
  });

  const locationResources = [...locationMap.values()];
  statusElement.textContent = `Checking ${locationResources.length.toLocaleString()} locations for ${titleCase(generationName)}...`;

  const details = await mapWithConcurrency(locationResources, 10, async resource => {
    try {
      const detail = await getCachedSessionResource(locationCache, resource.url);
      return {
        ...detail,
        regionName: resource.regionName,
        regionUrl: resource.regionUrl
      };
    } catch (error) {
      console.warn(`Could not load location ${resource.name}.`, error);
      return null;
    }
  });

  if (sequence !== requestSequence) return null;

  const locations = details
    .filter(location =>
      location &&
      (location.game_indices || []).some(index => index.generation?.name === generationName)
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    versionGroupName: versionGroup.name,
    regionNames: regionResources.map(region => region.name),
    locations
  };
}

async function loadLocationsForGame(versionGroupUrl, sequence) {
  window.showPageLoader?.("Finding locations across the Pokémon world...");
  statusElement.textContent = "Loading the selected game's regions and locations...";
  locationGrid.replaceChildren();
  countElement.textContent = "…";
  searchInput.disabled = true;

  try {
    const vgId = resourceId(versionGroupUrl);
    let result;
    try {
      result = await loadLocationsFromGraphQL(vgId);
    } catch (graphqlError) {
      console.warn("Falling back to PokéAPI REST locations lookup:", graphqlError);
      result = await loadLocationsFromREST(versionGroupUrl, sequence);
    }

    if (!result || sequence !== requestSequence) return;

    allLocations = result.locations;
    titleElement.textContent = titleCase(result.versionGroupName);
    regionLabel.textContent = result.regionNames.map(titleCase).join(" · ");
    searchInput.disabled = false;
    searchInput.value = pendingSearchQuery;
    pendingSearchQuery = "";
    currentPage = pendingPage;
    pendingPage = 1;
    applySearch();

    if (restoreScrollPosition > 0) {
      requestAnimationFrame(() => window.scrollTo(0, restoreScrollPosition));
    }

    if (!allLocations.length) {
      statusElement.textContent = "No locations with a matching generation index were returned for this game group.";
    }
  } catch (error) {
    if (sequence !== requestSequence) return;
    countElement.textContent = "—";
    statusElement.textContent = "Could not load locations from PokéAPI. Please try selecting the game again. If the problem continues, refresh the page.";
    console.error("Locations explorer request failed:", error);
  } finally {
    if (sequence === requestSequence) window.hidePageLoader?.();
  }
}

function getEncodedReturnHref() {
  const returnUrl = new URL("locations.html", window.location.href);
  if (gameSelect.value) returnUrl.searchParams.set("game", gameSelect.value);
  if (searchInput.value.trim()) returnUrl.searchParams.set("q", searchInput.value.trim());
  if (currentPage > 1) returnUrl.searchParams.set("page", String(currentPage));
  returnUrl.searchParams.set("scroll", String(Math.round(window.scrollY)));
  return returnUrl.href;
}

function createLocationCard(location, returnHref) {
  const card = document.createElement("article");
  card.className = "location-card";

  const top = document.createElement("div");
  top.className = "location-card-top";

  const icon = document.createElement("span");
  icon.className = "location-card-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "⌖";

  const id = document.createElement("span");
  id.className = "location-id";
  id.textContent = `LOCATION #${location.id}`;
  top.append(icon, id);

  const heading = document.createElement("h3");
  heading.className = "location-card-title";
  heading.textContent = titleCase(location.name);

  const region = document.createElement("p");
  region.className = "location-region";
  region.textContent = `Region · ${titleCase(location.region?.name || location.regionName || "Unknown")}`;

  const areaHeading = document.createElement("p");
  areaHeading.className = "location-area-heading";
  areaHeading.textContent = `AREAS (${location.areas?.length || 0})`;

  const areaList = document.createElement("div");
  areaList.className = "location-area-list";

  if (location.areas?.length) {
    location.areas.forEach(area => {
      const areaTag = document.createElement("span");
      areaTag.className = "location-area-tag";
      areaTag.textContent = titleCase(area.name);
      areaList.appendChild(areaTag);
    });
  } else {
    const noAreas = document.createElement("span");
    noAreas.className = "location-no-areas";
    noAreas.textContent = "No areas listed";
    areaList.appendChild(noAreas);
  }

  const detailsLink = document.createElement("a");
  detailsLink.className = "details-button location-details-button";
  const detailsUrl = new URL("location-details.html", window.location.href);
  detailsUrl.searchParams.set("id", location.id);
  detailsUrl.searchParams.set("return", returnHref);
  detailsLink.href = detailsUrl.href;
  detailsLink.textContent = "Explore location";

  card.append(top, heading, region, areaHeading, areaList, detailsLink);
  return card;
}

function applySearch() {
  const query = searchInput.value.trim().toLowerCase();
  visibleLocations = allLocations.filter(location => {
    const areaNames = (location.areas || []).map(area => area.name).join(" ");
    const regionName = location.region?.name || location.regionName || "";
    return (
      location.name.toLowerCase().includes(query) ||
      areaNames.toLowerCase().includes(query) ||
      regionName.toLowerCase().includes(query)
    );
  });
  renderLocations();
}

function renderLocations() {
  locationGrid.replaceChildren();
  countElement.textContent = visibleLocations.length.toLocaleString();

  const totalPages = Math.max(1, Math.ceil(visibleLocations.length / PAGE_SIZE));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = visibleLocations.slice(start, start + PAGE_SIZE);
  pageLabel.textContent = visibleLocations.length ? `Page ${currentPage} of ${totalPages}` : "";
  prevButton.disabled = currentPage === 1;
  nextButton.disabled = currentPage === totalPages;

  if (pageItems.length) {
    const fragment = document.createDocumentFragment();
    const returnHref = getEncodedReturnHref();
    pageItems.forEach(location => fragment.appendChild(createLocationCard(location, returnHref)));
    locationGrid.appendChild(fragment);
  }

  if (allLocations.length && !visibleLocations.length) {
    statusElement.textContent = "No locations match your search. Try another name.";
  } else if (visibleLocations.length) {
    statusElement.textContent = `Showing ${start + 1}–${start + pageItems.length} of ${visibleLocations.length.toLocaleString()} locations.`;
  }
}

gameSelect.addEventListener("change", () => {
  requestSequence += 1;
  const sequence = requestSequence;
  allLocations = [];
  visibleLocations = [];
  searchInput.value = "";
  pendingSearchQuery = "";
  pendingPage = 1;
  resetPagination();
  locationGrid.replaceChildren();
  regionLabel.textContent = "";

  if (!gameSelect.value) {
    titleElement.textContent = "Choose a game";
    countElement.textContent = "—";
    statusElement.textContent = "Choose a game version to load its locations.";
    searchInput.disabled = true;
    return;
  }

  loadLocationsForGame(gameSelect.value, sequence);
});

searchInput.addEventListener("input", debounce(() => {
  currentPage = 1;
  applySearch();
}));

function resetPagination() {
  currentPage = 1;
  pageLabel.textContent = "";
  prevButton.disabled = true;
  nextButton.disabled = true;
}

function changePage(step) {
  currentPage += step;
  renderLocations();
  document.querySelector(".location-results-heading").scrollIntoView({ behavior: "smooth" });
}
prevButton.addEventListener("click", () => changePage(-1));
nextButton.addEventListener("click", () => changePage(1));

async function initializeLocationsPage() {
  try {
    await loadGameOptions();
    const savedGame = initialLocationParams.get("game");

    if (savedGame && [...gameSelect.options].some(option => option.value === savedGame)) {
      gameSelect.value = savedGame;
      requestSequence += 1;
      await loadLocationsForGame(savedGame, requestSequence);
    } else {
      statusElement.textContent = "Choose a game version to explore its locations.";
    }
  } catch (error) {
    gameSelect.innerHTML = '<option value="">Could not load game versions</option>';
    statusElement.textContent = "Could not connect to PokéAPI. Refresh the page to try again.";
    console.error(error);
  } finally {
    signalPageReady();
  }
}

initializeLocationsPage();
