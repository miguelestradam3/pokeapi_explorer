// Uses PokéAPI's version resource to list every game version it currently exposes.
const VERSION_API_URL = "https://pokeapi.co/api/v2/version?limit=1000&offset=0";
// Gets the game list, count, and status message containers from the About page.
const gameVersionList = document.getElementById("gameVersionList");
const versionCount = document.getElementById("versionCount");
const versionStatus = document.getElementById("versionStatus");

// Formats API version slugs as readable game titles.
function formatVersionName(name) {
  const acronyms = { xd: "XD", go: "GO" };
  return name.split("-").map(word => acronyms[word] || word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

// Loads and renders the complete set of game versions from PokéAPI.
async function loadGameVersions() {
  try {
    const response = await fetch(VERSION_API_URL);
    if (!response.ok) throw new Error(`PokéAPI request failed (${response.status})`);
    const data = await response.json();
    const versions = data.results || [];
    versionCount.textContent = versions.length.toLocaleString();
    gameVersionList.replaceChildren();
    versions.forEach(version => {
      const link = document.createElement("a");
      link.className = "game-version-chip";
      link.href = version.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = formatVersionName(version.name);
      link.setAttribute("aria-label", `Open PokéAPI record for ${formatVersionName(version.name)}`);
      gameVersionList.appendChild(link);
    });
    versionStatus.textContent = `Showing all ${versions.length} versions returned by the API.`;
  } catch (error) {
    versionCount.textContent = "—";
    versionStatus.textContent = "Could not load game versions. Refresh the page to try again.";
    console.error(error);
  } finally {
    // Clears the shared loading screen once the API list or its error message is visible.
    window.dispatchEvent(new Event("page-data-ready"));
  }
}

// Starts loading the current API version list.
loadGameVersions();
