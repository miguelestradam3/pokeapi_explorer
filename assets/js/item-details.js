// Loads one item from PokéAPI, such as an evolution stone or a held item.
const API_URL = "https://pokeapi.co/api/v2";
const itemDetail = document.getElementById("itemDetail");
const itemDetailStatus = document.getElementById("itemDetailStatus");
const params = new URLSearchParams(window.location.search);
const itemIdentifier = params.get("item");
const returnUrl = params.get("return");
const backLink = document.querySelector(".back-link");

// Returns the visitor to the Pokémon profile the item was opened from.
if (returnUrl) {
  try {
    const parsed = new URL(returnUrl, window.location.href);
    if (parsed.origin === window.location.origin && parsed.pathname.endsWith("/details.html")) {
      backLink.href = parsed.href;
      backLink.textContent = "← Back to Pokémon details";
    } else if (parsed.origin === window.location.origin && parsed.pathname.endsWith("/items.html")) {
      backLink.href = parsed.href;
      backLink.textContent = "← Back to items";
    }
  } catch (error) {
    // Keeps the default link if the return URL is invalid.
  }
}

// Retrieves a JSON resource, reusing a saved copy for up to a day.
async function fetchJSON(url) {
  return window.PokeApiHelper.loadWithCache(`${url.endsWith("/encounters") ? "detail_v2" : "detail_v1"}:${url}`, async () => window.PokeApiHelper.fetchJSON(url));
}

function titleCase(value = "") {
  return String(value).replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

function metadataItem(label, value) {
  return `<div class="metadata-item"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value ?? "Not listed")}</strong></div>`;
}

// Picks the English entries of a localized list.
function english(entries) {
  return (entries || []).filter(entry => entry.language.name === "en");
}

// Converts a PokéAPI language code into the language's English name.
function languageName(code) {
  const special = { "ja-hrkt": "Japanese (Kana)", "ja-roma": "Japanese (Romaji)", "roomaji": "Japanese (Romaji)", "zh-hans": "Chinese (Simplified)", "zh-hant": "Chinese (Traditional)" };
  if (special[code.toLowerCase()]) return special[code.toLowerCase()];
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code);
  } catch (error) {
    return titleCase(code);
  }
}

// Replaces PokéAPI's inline reference markup, such as []{move:tackle}, with readable names.
function cleanText(text = "") {
  return text.replace(/\[([^\]]*)\]\{[^:}]+:([^}]+)\}/g, (match, label, name) => label || titleCase(name));
}

// Turns "Evolves A into B, C into D, or E into F." into a list; other sentences stay as text.
function formatSentence(sentence) {
  const match = sentence.match(/^(.*?\bEvolves)\s+(.+?)\.?$/i);
  const parts = match ? match[2].split(/\s*,\s*(?:or\s+|and\s+)?|\s+(?:or|and)\s+(?=an?\s)/).filter(Boolean) : [];
  if (parts.length < 2 || !parts.every(part => part.includes(" into "))) return `<p class="flavor-text">${escapeHTML(sentence)}</p>`;
  return `<p class="flavor-text">${escapeHTML(match[1])}:</p><ul class="effect-list">${parts.map(part => `<li>${escapeHTML(part.charAt(0).toUpperCase() + part.slice(1))}</li>`).join("")}</ul>`;
}

// Lays out an effect, which PokéAPI writes as "When it is used" followed by ": what it does".
function formatEffect(text) {
  if (!text) return emptyNote("No English effect description is available.");
  const blocks = [];
  cleanText(text).split("\n").forEach(line => {
    const trimmed = line.trim();
    if (!trimmed) return blocks.push(null);
    const last = blocks[blocks.length - 1];
    if (trimmed.startsWith(":")) blocks.push({ text: trimmed.slice(1).trim() });
    else if (last?.text && !/[.:!?]$/.test(last.text)) last.text += ` ${trimmed}`;
    else blocks.push({ text: trimmed });
  });
  return blocks.filter(Boolean).map((block, index, all) => {
    // A short line without a full stop introduces the text that follows it.
    if (!/[.!?]$/.test(block.text) && index < all.length - 1) return `<h4>${escapeHTML(block.text)}</h4>`;
    return block.text.split(/(?<=[.!?])\s+(?=[A-Z])/).map(formatSentence).join("");
  }).join("");
}

function emptyNote(message) {
  return `<p class="flavor-text">${escapeHTML(message)}</p>`;
}

function panel(title, body, extraClass = "") {
  return `<article class="info-panel ${extraClass}"><h3>${escapeHTML(title)}</h3>${body}</article>`;
}

function tiles(rows) {
  return `<div class="metadata-list">${rows.map(([label, value]) => metadataItem(label, value)).join("")}</div>`;
}

// Lists the Pokémon that can hold the item in the wild, with the chance in each game.
function holders(item) {
  if (!item.held_by_pokemon?.length) return emptyNote("No wild Pokémon are listed as holding this item.");
  return `<div class="move-scroll" tabindex="0"><div class="metadata-list">${item.held_by_pokemon.map(({ pokemon, version_details }) => `<div class="metadata-item"><a href="details.html?id=${encodeURIComponent(pokemon.name)}">${escapeHTML(titleCase(pokemon.name))}</a><p>${escapeHTML((version_details || []).map(detail => `${titleCase(detail.version.name)} (${detail.rarity}%)`).join(", "))}</p></div>`).join("")}</div></div>`;
}

// Gives each game its own color, the same on every item page. Stepping the hue by the
// golden angle keeps games that are next to each other in release order far apart in color.
function gameColor(versionGroup) {
  const id = Number(versionGroup.url.split("/").filter(Boolean).pop()) || 0;
  return `hsl(${Math.round(id * 137.508) % 360}, 68%, ${id % 2 ? 36 : 46}%)`;
}

// Shows purchase and sell prices in one colored card per game.
function prices(item) {
  if (!item.prices?.length) return emptyNote("No prices are listed for this item.");
  const games = new Map();
  item.prices.forEach(price => {
    const name = price.version_group.name;
    if (!games.has(name)) games.set(name, { versionGroup: price.version_group, entries: [] });
    games.get(name).entries.push(price);
  });
  const resourceId = group => Number(group.url.split("/").filter(Boolean).pop()) || 0;
  return `<div class="price-games">${[...games.values()].sort((a, b) => resourceId(a.versionGroup) - resourceId(b.versionGroup)).map(({ versionGroup, entries }) => `
    <div class="price-game" style="--game-color:${gameColor(versionGroup)}">
      <h4>${escapeHTML(titleCase(versionGroup.name))}</h4>
      ${entries.map(price => `${price.currency ? `<p class="price-currency">${escapeHTML(titleCase(price.currency.name))}</p>` : ""}${tiles([["Purchase Price", price.purchase_price], ["Sell Price", price.sell_price]])}`).join("")}
    </div>`).join("")}</div>`;
}

// Collects each Pokémon's encounter methods without repeats.
function addMethods(carriers, name, methods) {
  if (!carriers.has(name)) carriers.set(name, new Set());
  methods.forEach(method => carriers.get(name).add(method));
}

// Lists the locations where wild Pokémon carrying this item appear, which PokéAPI does record.
async function loadLocations(item) {
  const limit = window.PokeApiHelper.mapWithConcurrency;
  const areas = new Map();
  await limit(item.held_by_pokemon || [], 6, async ({ pokemon }) => {
    const encounters = await fetchJSON(`${pokemon.url.replace(/\/$/, "")}/encounters`);
    encounters.forEach(({ location_area, version_details }) => {
      if (!areas.has(location_area.url)) areas.set(location_area.url, new Map());
      const methods = version_details.flatMap(version => version.encounter_details.map(detail => titleCase(detail.method.name)));
      addMethods(areas.get(location_area.url), pokemon.name, methods);
    });
  });
  // Several areas can belong to one location, such as the floors of a cave, so they are merged.
  const locations = new Map();
  await limit([...areas], 6, async ([url, carriers]) => {
    const { location } = await fetchJSON(url);
    if (!locations.has(location.url)) locations.set(location.url, { name: titleCase(location.name), url: location.url, carriers: new Map() });
    carriers.forEach((methods, name) => addMethods(locations.get(location.url).carriers, name, methods));
  });
  const note = '<p class="flavor-text">PokéAPI does not record items lying on the ground, sold in a particular shop, or received as gifts.</p>';
  if (!locations.size) return `${emptyNote("No locations are recorded for this item.")}${note}`;
  const returnTo = encodeURIComponent(`item-details.html${window.location.search}`);
  const cards = [...locations.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(place => {
    const id = place.url.split("/").filter(Boolean).pop();
    return `<div class="metadata-item"><a href="location-details.html?id=${encodeURIComponent(id)}&amp;return=${returnTo}">${escapeHTML(place.name)} →</a>${[...place.carriers].map(([name, methods]) => `<div class="carrier-row"><b>${escapeHTML(titleCase(name))}</b>${[...methods].map(method => `<span class="info-tag">${escapeHTML(method)}</span>`).join("")}</div>`).join("")}</div>`;
  }).join("");
  return `<p class="flavor-text">Get it from a wild Pokémon that carries it. Each Pokémon is listed with how you encounter it there.</p><div class="move-scroll" tabindex="0"><div class="metadata-list">${cards}</div></div>${note}`;
}

// Shows the English in-game description for every version group.
function descriptions(item) {
  const entries = english(item.flavor_text_entries);
  if (!entries.length) return emptyNote("No English in-game descriptions are available.");
  return `<div class="move-scroll" tabindex="0"><div class="metadata-list">${entries.map(entry => `<div class="metadata-item"><span>${escapeHTML(titleCase(entry.version_group.name))}</span><p>${escapeHTML(entry.text.replace(/\s+/g, " "))}</p></div>`).join("")}</div></div>`;
}

// Fills a panel that needs extra requests, without blocking the rest of the page.
async function fillPanel(id, loader) {
  const target = document.getElementById(id);
  try {
    target.innerHTML = await loader();
  } catch (error) {
    target.innerHTML = emptyNote("This information could not be loaded. Refresh to try again.");
    console.error(error);
  }
}

async function loadFlingEffect(item) {
  if (!item.fling_effect) return emptyNote("No special effect when flung.");
  const fling = await fetchJSON(item.fling_effect.url);
  return `<h4>${escapeHTML(titleCase(item.fling_effect.name))}</h4>${formatEffect(english(fling.effect_entries)[0]?.effect)}`;
}

async function loadMachines(item) {
  if (!item.machines?.length) return emptyNote("This item is not a TM, HM, or TR.");
  const machines = await Promise.all(item.machines.map(entry => fetchJSON(entry.machine.url)));
  return tiles(machines.map((machine, index) => [titleCase(item.machines[index].version_group.name), titleCase(machine.move.name)]));
}

// Finds the baby Pokémon that hatches when a parent holds this item while breeding.
async function loadBabyTrigger(item) {
  if (!item.baby_trigger_for) return emptyNote("This item does not affect which baby Pokémon hatches.");
  const { chain } = await fetchJSON(item.baby_trigger_for.url);
  return `<p class="flavor-text">A parent must hold this item for this baby Pokémon to hatch:</p><div class="tag-cloud"><a class="info-tag evolution-link" href="details.html?id=${encodeURIComponent(chain.species.name)}">${escapeHTML(titleCase(chain.species.name))}</a></div>`;
}

// Builds the complete item profile.
function renderItem(item) {
  const name = english(item.names)[0]?.name || titleCase(item.name);
  const effect = english(item.effect_entries)[0];
  const description = english(item.flavor_text_entries).pop()?.text?.replace(/\s+/g, " ") || "";
  const attributes = item.attributes?.length
    ? `<div class="tag-cloud">${item.attributes.map(entry => `<span class="info-tag">${escapeHTML(titleCase(entry.name))}</span>`).join("")}</div>`
    : emptyNote("No attributes are listed.");
  const gameIndices = item.game_indices?.length
    ? tiles(item.game_indices.map(entry => [`Generation ${entry.generation.name.replace("generation-", "").toUpperCase()}`, entry.game_index]))
    : emptyNote("No game index numbers are listed.");
  const names = item.names?.length ? tiles(item.names.map(entry => [languageName(entry.language.name), entry.name])) : emptyNote("No translated names are listed.");
  const loading = id => `<div id="${id}">${emptyNote("Loading...")}</div>`;

  itemDetail.innerHTML = `
    <section class="info-panel" style="margin-bottom:24px">
      <p class="detail-number">ITEM #${escapeHTML(item.id)}</p>
      ${item.sprites?.default ? `<img class="item-art" src="${escapeHTML(item.sprites.default)}" alt="${escapeHTML(name)}" width="96" height="96" onerror="this.hidden=true">` : ""}
      <h1 class="detail-title">${escapeHTML(name)}</h1>
      <p class="flavor-text">${escapeHTML(description)}</p>
    </section>
    <section class="detail-sections">
      ${panel("Where to Find", loading("itemLocations"), "move-wide")}
      ${panel("Effect", formatEffect(effect?.effect))}
      ${panel("Short Effect", formatEffect(effect?.short_effect))}
      ${panel("Item Information", tiles([["Category", item.category ? titleCase(item.category.name) : null], ["Fling power", item.fling_power]]))}
      ${panel("Attributes", attributes)}
      ${panel("Fling Effect", loading("itemFling"))}
      ${panel("Prices", prices(item))}
      ${panel("Held by Wild Pokémon", holders(item))}
      ${panel("Baby Pokémon Trigger", loading("itemBaby"))}
      ${panel("Machines", loading("itemMachines"))}
      ${panel("Game Index Numbers", gameIndices)}
      ${panel("Names in Other Languages", names)}
      ${panel("Descriptions by Game", descriptions(item))}
    </section>`;
  document.title = `${name} | Item Details | Pokédex`;
  fillPanel("itemLocations", () => loadLocations(item));
  fillPanel("itemFling", () => loadFlingEffect(item));
  fillPanel("itemBaby", () => loadBabyTrigger(item));
  fillPanel("itemMachines", () => loadMachines(item));
}

// Loads the selected item when the page opens.
async function initializeItemDetails() {
  if (!itemIdentifier) {
    itemDetailStatus.textContent = "No item was selected. Choose one from the Items page.";
    window.PokeApiHelper.signalPageReady();
    return;
  }
  try {
    renderItem(await fetchJSON(`${API_URL}/item/${encodeURIComponent(itemIdentifier.toLowerCase())}`));
    itemDetailStatus.classList.add("hidden");
  } catch (error) {
    itemDetailStatus.textContent = "Unable to load this item. Check the item name or try again later.";
    console.error(error);
  } finally {
    window.PokeApiHelper.signalPageReady();
  }
}

initializeItemDetails();
