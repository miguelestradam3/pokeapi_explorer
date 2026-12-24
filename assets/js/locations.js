// PokéAPI resources used by the location explorer.
const API_BASE = "https://pokeapi.co/api/v2";
const VERSION_GROUPS_URL = `${API_BASE}/version-group?limit=1000&offset=0`;

// Page elements.
const gameSelect = document.getElementById("locationGameSelect");
const searchInput = document.getElementById("locationSearch");
const titleElement = document.getElementById("locationTitle");
const countElement = document.getElementById("locationCount");
const regionLabel = document.getElementById("locationRegionLabel");
const statusElement = document.getElementById("locationStatus");
const locationGrid = document.getElementById("locationGrid");
const initialLocationParams = new URLSearchParams(window.location.search);
let pendingSearchQuery = initialLocationParams.get("q") || "";
const restoreScrollPosition = Number(initialLocationParams.get("scroll")) || 0;

// Cached API data prevents repeated requests when visitors switch between games.
const locationCache = new Map();
const regionCache = new Map();
let allLocations = [];
let visibleLocations = [];
let requestSequence = 0;

// Pagination matches the other listing pages.
const PAGE_SIZE = 24;
const pageLabel = document.getElementById("pageLabel");
const prevButton = document.getElementById("prevButton");
const nextButton = document.getElementById("nextButton");
let currentPage = 1;
let pendingPage = Number.parseInt(initialLocationParams.get("page"), 10) || 1;

// Converts API slugs into readable labels.
function formatName(value) {
  return value
    .split("-")
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
function getResourceId(url) {
  return url.match(/\/(\d+)\/?$/)?.[1] || "";
}

// Fetches JSON and reports useful errors for failed API responses.
async function fetchResource(url, attempts = 4) {
  if (window.PokeApiHelper) return window.PokeApiHelper.fetchJSON(url, { attempts });
  let lastError;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.status === 429 || response.status >= 500) {
        const retryAfter = Number(response.headers.get("Retry-After"));
        const delay = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 700 * (attempt + 1);
        throw Object.assign(new Error(`PokéAPI request failed (${response.status})`), {
          retryable: true,
          delay
        });
      }

      if (!response.ok) {
        throw new Error(`PokéAPI request failed (${response.status})`);
      }

      return await response.json();
    } catch (error) {
      lastError = error;
      const canRetry = error.retryable || error instanceof TypeError;
      if (!canRetry || attempt === attempts - 1) break;
      await new Promise(resolve => setTimeout(resolve, error.delay || 700 * (attempt + 1)));
    }
  }

  throw lastError || new Error("Unable to reach PokéAPI.");
}

// Runs asynchronous work with a bounded concurrency limit.
async function mapWithConcurrency(items, limit, callback) {
  if (window.PokeApiHelper) return window.PokeApiHelper.mapWithConcurrency(items, limit, callback);
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      results[currentIndex] = await callback(items[currentIndex], currentIndex);
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => worker()
  );

  await Promise.all(workers);
  return results;
}

// Loads the lightweight version-group list for the game filter using cached GraphQL with REST fallback.
async function loadGameOptions() {
  let groups = null;
  if (window.PokeApiHelper) {
    try {
      groups = await window.PokeApiHelper.loadWithCache("version_groups_v1", async () => {
        const data = await window.PokeApiHelper.queryGraphQL(`{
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
  }

  if (!groups) {
    const data = await fetchResource(VERSION_GROUPS_URL);
    groups = (data.results || []).slice().sort((a, b) => {
      return Number(getResourceId(a.url)) - Number(getResourceId(b.url));
    });
  }

  gameSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select a game version...";
  gameSelect.appendChild(placeholder);

  groups.forEach(group => {
    const option = document.createElement("option");
    option.value = group.url;
    option.textContent = formatName(group.name);
    gameSelect.appendChild(option);
  });

  gameSelect.disabled = false;
  return groups;
}

// Retrieves a region and caches its full response (REST fallback).
async function getRegion(url) {
  if (!regionCache.has(url)) {
    const request = fetchResource(url).catch(error => {
      regionCache.delete(url);
      throw error;
    });
    regionCache.set(url, request);
  }
  return regionCache.get(url);
}

// Retrieves a location and caches its full response (REST fallback).
async function getLocation(url) {
  if (!locationCache.has(url)) {
    const request = fetchResource(url).catch(error => {
      locationCache.delete(url);
      throw error;
    });
    locationCache.set(url, request);
  }
  return locationCache.get(url);
}

// Loads all locations for a version group in one cached GraphQL request.
async function loadLocationsFromGraphQL(versionGroupId) {
  if (!window.PokeApiHelper || !versionGroupId) throw new Error("GraphQL location lookup unavailable.");

  return window.PokeApiHelper.loadWithCache(`locations_vg_v1:${versionGroupId}`, async () => {
    const data = await window.PokeApiHelper.queryGraphQL(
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
    const regions = (versionGroup.versiongroupregions || [])
      .map(entry => entry.region)
      .filter(Boolean);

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
  const regions = await mapWithConcurrency(regionResources, 5, region => getRegion(region.url));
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
  statusElement.textContent = `Checking ${locationResources.length.toLocaleString()} locations for ${formatName(generationName)}...`;

  const details = await mapWithConcurrency(locationResources, 10, async resource => {
    try {
      const detail = await getLocation(resource.url);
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

// Loads locations belonging to the regions included in the selected game group.
async function loadLocationsForGame(versionGroupUrl, sequence) {
  window.showPageLoader?.("Finding locations across the Pokémon world...");
  statusElement.textContent = "Loading the selected game's regions and locations...";
  locationGrid.replaceChildren();
  countElement.textContent = "…";
  searchInput.disabled = true;

  try {
    const vgId = getResourceId(versionGroupUrl);
    let result;
    try {
      result = await loadLocationsFromGraphQL(vgId);
    } catch (graphqlError) {
      console.warn("Falling back to PokéAPI REST locations lookup:", graphqlError);
      result = await loadLocationsFromREST(versionGroupUrl, sequence);
    }

    if (!result || sequence !== requestSequence) return;

    allLocations = result.locations;
    titleElement.textContent = formatName(result.versionGroupName);
    regionLabel.textContent = result.regionNames.map(formatName).join(" · ");
    searchInput.disabled = false;
    searchInput.value = pendingSearchQuery;
    pendingSearchQuery = "";
    currentPage = pendingPage;
    pendingPage = 1;
    applySearch();

    // Restore the visitor to the same position after the filtered cards render.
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

// Creates a location card using DOM nodes and textContent for safe rendering.
function createLocationCard(location) {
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
  heading.textContent = formatName(location.name);

  const region = document.createElement("p");
  region.className = "location-region";
  region.textContent = `Region · ${formatName(location.region?.name || location.regionName || "Unknown")}`;

  const areaHeading = document.createElement("p");
  areaHeading.className = "location-area-heading";
  areaHeading.textContent = `AREAS (${location.areas?.length || 0})`;

  const areaList = document.createElement("div");
  areaList.className = "location-area-list";

  if (location.areas?.length) {
    location.areas.forEach(area => {
      const areaTag = document.createElement("span");
      areaTag.className = "location-area-tag";
      areaTag.textContent = formatName(area.name);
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
  const returnUrl = new URL("locations.html", window.location.href);
  if (gameSelect.value) returnUrl.searchParams.set("game", gameSelect.value);
  if (searchInput.value.trim()) returnUrl.searchParams.set("q", searchInput.value.trim());
  if (currentPage > 1) returnUrl.searchParams.set("page", String(currentPage));
  returnUrl.searchParams.set("scroll", String(Math.round(window.scrollY)));
  const detailsUrl = new URL("location-details.html", window.location.href);
  detailsUrl.searchParams.set("id", location.id);
  detailsUrl.searchParams.set("return", returnUrl.href);
  detailsLink.href = detailsUrl.href;
  detailsLink.textContent = "Explore location";

  card.append(top, heading, region, areaHeading, areaList, detailsLink);
  return card;
}

// Filters the loaded locations by location, area, or region name.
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

// Renders the filtered location cards and their count.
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

  pageItems.forEach(location => {
    locationGrid.appendChild(createLocationCard(location));
  });

  if (allLocations.length && !visibleLocations.length) {
    statusElement.textContent = "No locations match your search. Try another name.";
  } else if (visibleLocations.length) {
    statusElement.textContent = `Showing ${start + 1}–${start + pageItems.length} of ${visibleLocations.length.toLocaleString()} locations.`;
  }
}

// Starts loading a new game selection and ignores results from older requests.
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

// Updates the visible cards as the visitor types.
searchInput.addEventListener("input", () => {
  currentPage = 1;
  applySearch();
});

// Clears the page position while a new set of locations loads.
function resetPagination() {
  currentPage = 1;
  pageLabel.textContent = "";
  prevButton.disabled = true;
  nextButton.disabled = true;
}

// Moves between result pages and returns to the top of the list.
function changePage(step) {
  currentPage += step;
  renderLocations();
  document.querySelector(".location-results-heading").scrollIntoView({ behavior: "smooth" });
}
prevButton.addEventListener("click", () => changePage(-1));
nextButton.addEventListener("click", () => changePage(1));

// Loads game choices when the page opens.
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
    // Releases the shared page loader after the game filter is ready.
    if (window.PokeApiHelper) window.PokeApiHelper.signalPageReady();
    else window.dispatchEvent(new Event("page-data-ready"));
  }
}

initializeLocationsPage();
