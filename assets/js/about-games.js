// Uses PokéAPI's version resource to list every game version it currently exposes.
const VERSION_API_URL = "https://pokeapi.co/api/v2/version?limit=1000&offset=0";
const gameVersionList = document.getElementById("gameVersionList");
const versionCount = document.getElementById("versionCount");
const versionStatus = document.getElementById("versionStatus");
const { fetchJSON, loadWithCache, signalPageReady } = window.PokeApiHelper;

function formatVersionName(name) {
  const acronyms = { xd: "XD", go: "GO" };
  return name.split("-").map(word => acronyms[word] || word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

async function loadGameVersions() {
  try {
    const data = await loadWithCache("about_versions_v1", () => fetchJSON(VERSION_API_URL));
    const versions = data.results || [];
    versionCount.textContent = versions.length.toLocaleString();
    const fragment = document.createDocumentFragment();
    versions.forEach(version => {
      const link = document.createElement("a");
      link.className = "game-version-chip";
      link.href = version.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = formatVersionName(version.name);
      link.setAttribute("aria-label", `Open PokéAPI record for ${formatVersionName(version.name)}`);
      fragment.appendChild(link);
    });
    gameVersionList.replaceChildren(fragment);
    versionStatus.textContent = `Showing all ${versions.length} versions returned by the API.`;
  } catch (error) {
    versionCount.textContent = "—";
    versionStatus.textContent = "Could not load game versions. Refresh the page to try again.";
    console.error(error);
  } finally {
    signalPageReady();
  }
}

loadGameVersions();
