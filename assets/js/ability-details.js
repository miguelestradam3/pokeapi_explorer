// Loads and renders every field returned by the PokéAPI Ability endpoint.
const API_URL = "https://pokeapi.co/api/v2";
const abilityDetail = document.getElementById("abilityDetail");
const abilityDetailStatus = document.getElementById("abilityDetailStatus");
const params = new URLSearchParams(window.location.search);
const abilityIdentifier = params.get("ability");
const returnUrl = params.get("return");
const backLink = document.querySelector(".back-link");

// Preserve the Pokémon profile that the user came from.
if (returnUrl) {
  try {
    const parsed = new URL(returnUrl, window.location.href);
    if (parsed.origin === window.location.origin && parsed.pathname.endsWith("/details.html")) {
      backLink.href = parsed.href;
      backLink.textContent = "← Back to Pokémon details";
    } else if (parsed.origin === window.location.origin && parsed.pathname.endsWith("/abilities.html")) {
      backLink.href = parsed.href;
      backLink.textContent = "← Back to abilities";
    } else if (parsed.origin === window.location.origin && parsed.pathname.endsWith("/game-details.html")) {
      backLink.href = parsed.href;
      backLink.textContent = "← Back to game details";
    }
  } catch (error) {
    // Keep the default link if the return URL is invalid.
  }
}

// Retrieves a JSON resource, reusing a saved copy for up to a day.
async function fetchJSON(url) {
  return window.PokeApiHelper.loadWithCache(`detail_v1:${url}`, async () => window.PokeApiHelper.fetchJSON(url));
}

function titleCase(value = "") {
  return String(value).replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

// Formats a generation slug with its Roman numeral in capitals, such as "Generation III".
function generationLabel(value) {
  return `Generation ${value.replace("generation-", "").toUpperCase()}`;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

function safeURL(url) {
  try {
    const parsed = new URL(url);
    return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
}

function resourceLink(resource, label = null) {
  if (!resource) return "Not provided";
  const url = safeURL(resource.url);
  const text = label || titleCase(resource.name || "Resource");
  return url
    ? `<a href="${escapeHTML(url)}" target="_blank" rel="noopener">${escapeHTML(text)}</a>`
    : escapeHTML(text);
}

function panel(title, content, description = "") {
  return `<article class="info-panel"><h3>${escapeHTML(title)}</h3>${description ? `<p class="flavor-text">${escapeHTML(description)}</p>` : ""}${content}</article>`;
}

function emptyMessage(message) {
  return `<p class="flavor-text">${escapeHTML(message)}</p>`;
}

function metadataItem(label, value, options = {}) {
  const rendered = options.html ? (value ?? "Not listed") : escapeHTML(value ?? "Not listed");
  return `<div class="metadata-item"><span>${escapeHTML(label)}</span><strong>${rendered}</strong></div>`;
}

function metadataList(items) {
  return `<div class="metadata-list">${items.join("")}</div>`;
}

// Converts a PokéAPI language code into the language's full English name.
function languageLabel(language) {
  const code = language?.name;
  if (!code) return "Unknown language";
  const special = { "ja-hrkt": "Japanese (Kana)", "ja-roma": "Japanese (Romaji)", "roomaji": "Japanese (Romaji)", "zh-hans": "Chinese (Simplified)", "zh-hant": "Chinese (Traditional)" };
  if (special[code.toLowerCase()]) return special[code.toLowerCase()];
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code);
  } catch (error) {
    return titleCase(code);
  }
}

function renderEffectEntries(entries, effectProperty = "effect") {
  if (!entries?.length) return emptyMessage("No effect descriptions are available.");
  return `<div class="ability-entry-list">${entries.map(entry => `
    <section class="ability-entry"><h4>${escapeHTML(languageLabel(entry.language))}</h4>
      <p>${escapeHTML(entry[effectProperty] || "No description provided.")}</p>
      ${entry.short_effect ? `<p><strong>Short effect:</strong> ${escapeHTML(entry.short_effect)}</p>` : ""}
    </section>`).join("")}</div>`;
}

function renderNames(names) {
  if (!names?.length) return emptyMessage("No localized names are available.");
  return metadataList(names.map(item => metadataItem(languageLabel(item.language), item.name)));
}

function renderPokemon(entries) {
  if (!entries?.length) return emptyMessage("The API does not list any Pokémon for this ability.");
  const sorted = [...entries].sort((a, b) => a.pokemon.name.localeCompare(b.pokemon.name));
  return `<div class="tag-cloud">${sorted.map(entry => `<a class="info-tag evolution-link" href="details.html?id=${encodeURIComponent(entry.pokemon.name)}">${escapeHTML(titleCase(entry.pokemon.name))}${entry.is_hidden ? " (Hidden)" : ""}</a>`).join("")}</div>`;
}

function renderAbility(ability) {
  const pokemon = ability.pokemon || [];
  const hiddenCount = pokemon.filter(entry => entry.is_hidden).length;
  const regularCount = pokemon.length - hiddenCount;
  const englishEffect = ability.effect_entries?.find(entry => entry.language?.name === "en");
  const generation = ability.generation;

  abilityDetail.innerHTML = `
    <section class="detail-hero"><div class="detail-art"><img src="assets/img/pokeball-512.png" alt="Poké Ball ability icon"></div>
      <div><p class="detail-number">POKÉMON ABILITY · #${escapeHTML(ability.id)}</p>
        <h1 class="detail-title">${escapeHTML(titleCase(ability.name))}</h1>
        <p class="flavor-text">${escapeHTML(englishEffect?.short_effect || englishEffect?.effect || "No English summary is available.")}</p>
        <div class="quick-facts">
          <div class="fact-box"><span>Introduced</span><strong>${escapeHTML(generation ? generationLabel(generation.name) : "Unknown")}</strong></div>
          <div class="fact-box"><span>Pokémon</span><strong>${pokemon.length}</strong></div>
          <div class="fact-box"><span>Hidden users</span><strong>${hiddenCount}</strong></div>
          <div class="fact-box"><span>Main series</span><strong>${ability.is_main_series ? "Yes" : "No"}</strong></div>
        </div>
      </div>
    </section>
    <section class="detail-sections">
      ${panel("Ability Effect", renderEffectEntries(ability.effect_entries), "All effect descriptions returned by the API, grouped by language.")}
      ${panel("Pokémon That Can Have This Ability", renderPokemon(pokemon), `${regularCount} regular-ability entries · ${hiddenCount} hidden-ability entries.`)}
      ${panel("Localized Ability Names", renderNames(ability.names), "Names are shown in the languages provided by the API.")}
      ${panel("Ability Resource Metadata", metadataList([
        metadataItem("Resource ID", ability.id),
        metadataItem("API name / slug", ability.name),
        metadataItem("Display name (English)", ability.names?.find(item => item.language?.name === "en")?.name || titleCase(ability.name)),
        metadataItem("Main series ability", ability.is_main_series ? "Yes" : "No"),
        metadataItem("Generation introduced", generation ? generationLabel(generation.name) : "Not provided"),
        metadataItem("Generation resource", generation ? resourceLink(generation, "Open generation endpoint ↗") : "Not provided", { html: true }),
        metadataItem("Number of localized names", ability.names?.length ?? 0),
        metadataItem("Number of effect descriptions", ability.effect_entries?.length ?? 0),
        metadataItem("Number of flavor-text entries", ability.flavor_text_entries?.length ?? 0),
        metadataItem("Number of historical changes", ability.effect_changes?.length ?? 0),
        metadataItem("Number of associated Pokémon", pokemon.length),
        metadataItem("Regular ability entries", regularCount),
        metadataItem("Hidden ability entries", hiddenCount)
      ]), "Values and counts are derived from the Ability JSON response.")}
    </section>`;
}

async function initializeAbility() {
  if (!abilityIdentifier) {
    abilityDetailStatus.textContent = "No ability was selected. Return to a Pokémon profile and choose an ability.";
    window.PokeApiHelper.signalPageReady();
    return;
  }
  try {
    const ability = await fetchJSON(`${API_URL}/ability/${encodeURIComponent(abilityIdentifier.toLowerCase())}/`);
    document.title = `${titleCase(ability.name)} | Ability | Pokédex`;
    renderAbility(ability);
    abilityDetailStatus.classList.add("hidden");
  } catch (error) {
    abilityDetailStatus.textContent = "Unable to load this ability. Check its name and try again.";
    console.error(error);
  } finally {
    window.PokeApiHelper.signalPageReady();
  }
}

initializeAbility();
