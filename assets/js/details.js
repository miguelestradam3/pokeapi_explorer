// Loads a full Pokémon profile with parallelized species, weakness, and encounter requests.
const API_URL = "https://pokeapi.co/api/v2";
const MOVE_PREVIEW_COUNT = 60;
const { titleCase, escapeHTML, resourceId, loadWithCache, mapWithConcurrency, signalPageReady } = window.PokeApiHelper;

const detailStatus = document.getElementById("detailStatus");
const pokemonDetail = document.getElementById("pokemonDetail");
const pokemonIdentifier = new URLSearchParams(window.location.search).get("id");
const returnUrlParameter = new URLSearchParams(window.location.search).get("return");
const detailBackLink = document.querySelector(".back-link");

if (returnUrlParameter) {
  try {
    const returnUrl = new URL(returnUrlParameter, window.location.href);
    const listingPages = {
      "index.html": "Pokémon",
      "games.html": "By game",
      "evolutions.html": "Evolutions",
      "legendary.html": "Legendary & Mythical",
      "game-details.html": "game details"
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

// Drops large fields this page never reads, so more responses fit in browser storage.
function trimResponse(data) {
  if (data.encounter_method_rates) return { location: data.location };
  if (Array.isArray(data)) {
    return data.map(({ location_area, version_details }) => ({
      location_area,
      version_details: version_details.map(({ version, max_chance, encounter_details }) => ({
        version,
        max_chance,
        encounter_details: encounter_details.map(({ chance, method, condition_values }) => ({ chance, method, condition_values }))
      }))
    }));
  }
  if (data.damage_relations) return { damage_relations: data.damage_relations };
  if (data.sprites) delete data.sprites.versions;
  if (data.moves) data.moves = data.moves.map(({ move }) => ({ move }));
  if (data.flavor_text_entries) data.flavor_text_entries = data.flavor_text_entries.filter(item => item.language.name === "en");
  return data;
}

function fetchJSON(url) {
  return loadWithCache(
    `${url.endsWith("/encounters") ? "detail_v2" : "detail_v1"}:${url}`,
    async () => trimResponse(await window.PokeApiHelper.fetchJSON(url))
  );
}

function typeBadge(typeName) {
  const safeType = escapeHTML(typeName);
  return `<span class="type-badge type-${safeType}">${safeType}</span>`;
}

function getEnglishFlavor(species) {
  const entry = species.flavor_text_entries?.find(item => item.language.name === "en");
  return entry ? entry.flavor_text.replace(/[\n\f]/g, " ").replace(/\s+/g, " ") : "No English Pokédex description is available.";
}

function metadataItem(label, value) {
  return `<div class="metadata-item"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value ?? "Unknown")}</strong></div>`;
}

// Picks a bar color: red at 30 or lower, through orange and yellow, to green at 120 or higher.
function statColor(value) {
  const strength = Math.max(0, Math.min(1, (value - 30) / 90));
  return `hsl(${Math.round(strength * 120)}, 75%, 42%)`;
}

function buildStats(stats) {
  return stats.map(item => {
    const value = item.base_stat;
    const percentage = Math.min(100, (value / 255) * 100);
    return `<div class="stat-row"><span>${escapeHTML(item.stat.name.replace("-", " "))}</span><strong>${value}</strong><div class="stat-track"><div class="stat-fill" style="width:${percentage}%;background:${statColor(value)}"></div></div></div>`;
  }).join("");
}

function collectSprites(sprites) {
  const spriteList = [];
  const seen = new Set();
  const addSprite = (label, url) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    spriteList.push({ label, url });
  };
  addSprite("Front default", sprites.front_default);
  addSprite("Front shiny", sprites.front_shiny);
  addSprite("Back default", sprites.back_default);
  addSprite("Back shiny", sprites.back_shiny);
  addSprite("Official artwork", sprites.other?.["official-artwork"]?.front_default);
  addSprite("Dream World", sprites.other?.dream_world?.front_default);
  addSprite("Home", sprites.other?.home?.front_default);
  addSprite("Showdown", sprites.other?.showdown?.front_default);
  return spriteList;
}

function buildTagCloud(items, getName) {
  if (!items?.length) return '<p class="flavor-text">No data available.</p>';
  return `<div class="tag-cloud">${items.map(item => `<span class="info-tag">${escapeHTML(getName(item))}</span>`).join("")}</div>`;
}

function buildMoveLinks(moves, returnTo) {
  if (!moves.length) return '<p class="flavor-text">No data available.</p>';
  const links = moves.map(({ move }) => `<a class="info-tag evolution-link" href="move-details.html?move=${encodeURIComponent(move.name)}&amp;return=${returnTo}">${escapeHTML(titleCase(move.name))}</a>`).join("");
  if (moves.length <= MOVE_PREVIEW_COUNT) return `<div class="tag-cloud">${links}</div>`;
  return `<div class="tag-cloud moves-collapsed" id="moveList">${links}</div><button class="moves-toggle" type="button" aria-controls="moveList" aria-expanded="false">Show all ${moves.length} moves</button>`;
}

pokemonDetail.addEventListener("click", event => {
  const button = event.target.closest(".moves-toggle");
  if (!button) return;
  const list = document.getElementById("moveList");
  const expanded = !list.classList.toggle("moves-collapsed");
  button.setAttribute("aria-expanded", String(expanded));
  button.textContent = expanded ? "Show fewer moves" : `Show all ${list.children.length} moves`;
});

function buildEvolutionFamily(names) {
  if (names.length <= 1) return "";
  const links = names.map(name => `<a class="info-tag evolution-link" href="details.html?id=${encodeURIComponent(name)}" aria-label="View ${escapeHTML(titleCase(name))} details">${escapeHTML(titleCase(name))}</a>`).join("");
  return `<h3 style="margin-top:24px">Evolution Family</h3><div class="tag-cloud">${links}</div>`;
}

function describeEvolution(detail, fromName) {
  const name = resource => titleCase(resource.name);
  const trigger = detail.trigger?.name;
  let action;
  if (trigger === "level-up") action = detail.min_level ? `Reach level ${detail.min_level}` : "Level up";
  else if (trigger === "use-item") action = detail.item ? `Use a ${name(detail.item)}` : "Use an item";
  else if (trigger === "trade") action = "Trade";
  else action = titleCase(trigger || "Special condition");
  const conditions = [
    trigger !== "level-up" && detail.min_level && `at level ${detail.min_level} or higher`,
    trigger !== "use-item" && detail.item && `with a ${name(detail.item)}`,
    detail.held_item && `while holding a ${name(detail.held_item)}`,
    detail.min_happiness && `with friendship of at least ${detail.min_happiness}`,
    detail.min_affection && `with affection of at least ${detail.min_affection}`,
    detail.min_beauty && `with beauty of at least ${detail.min_beauty}`,
    detail.time_of_day && (detail.time_of_day === "day" || detail.time_of_day === "night" ? `during the ${detail.time_of_day}` : `at ${titleCase(detail.time_of_day)}`),
    detail.location && `at ${name(detail.location)}`,
    detail.region && `in the ${name(detail.region)} region`,
    detail.known_move && `knowing the move ${name(detail.known_move)}`,
    detail.known_move_type && `knowing a ${name(detail.known_move_type)}-type move`,
    detail.used_move && `after using ${name(detail.used_move)}${detail.min_move_count ? ` ${detail.min_move_count} times` : ""}`,
    detail.min_steps && `after walking ${detail.min_steps} steps with it`,
    detail.min_damage_taken && `after taking at least ${detail.min_damage_taken} damage`,
    detail.party_species && `with ${name(detail.party_species)} in your party`,
    detail.party_type && `with a ${name(detail.party_type)}-type Pokémon in your party`,
    detail.trade_species && `for a ${name(detail.trade_species)}`,
    detail.gender === 1 && "(female only)",
    detail.gender === 2 && "(male only)",
    detail.relative_physical_stats === 1 && "with Attack higher than Defense",
    detail.relative_physical_stats === -1 && "with Defense higher than Attack",
    detail.relative_physical_stats === 0 && "with Attack equal to Defense",
    detail.needs_overworld_rain && "while it is raining",
    detail.turn_upside_down && "while holding the console upside down",
    detail.near_special_rock && "near a special rock",
    detail.needs_multiplayer && "during multiplayer",
    detail.required_pokemon_form && detail.required_pokemon_form.name !== fromName && `(from ${name(detail.required_pokemon_form)})`,
    detail.evolved_pokemon_form && detail.evolved_pokemon_form.name.includes("-") && `(becomes ${name(detail.evolved_pokemon_form)})`
  ].filter(Boolean);
  const levelNote = (detail.item || detail.held_item) && !detail.min_level ? " (no minimum level)" : "";
  return [action, ...conditions].join(" ") + levelNote;
}

function itemLink(item, returnTo) {
  return `item-details.html?item=${encodeURIComponent(item.name)}&amp;return=${returnTo}`;
}

function linkItemNames(text, items, returnTo) {
  return items.reduce((html, item) => {
    const label = escapeHTML(titleCase(item.name));
    return html.replace(label, `<a href="${itemLink(item, returnTo)}">${label}</a>`);
  }, escapeHTML(text));
}

function evolutionItemImage(item, returnTo) {
  return `<a href="${itemLink(item, returnTo)}" aria-label="View ${escapeHTML(titleCase(item.name))} details"><img class="evolution-item" src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/${encodeURIComponent(item.name)}.png" alt="${escapeHTML(titleCase(item.name))}" width="30" height="30" loading="lazy" decoding="async" onerror="this.hidden=true"></a>`;
}

function buildEvolutionRequirements(chain, returnTo) {
  const speciesLink = species => `<a href="details.html?id=${encodeURIComponent(resourceId(species.url) || species.name)}">${escapeHTML(titleCase(species.name))}</a>`;
  const steps = [];
  const walk = node => node.evolves_to.forEach(next => {
    const methods = new Map();
    (next.evolution_details || []).forEach(detail => {
      const items = [detail.item, detail.held_item].filter(Boolean);
      methods.set(describeEvolution(detail, node.species.name), items);
    });
    const lines = [...methods].map(([text, items]) => `<p>${items.map(item => evolutionItemImage(item, returnTo)).join("")}<span>${linkItemNames(text, items, returnTo)}</span></p>`).join("");
    steps.push(`<div class="metadata-item evolution-step"><strong>${speciesLink(node.species)} → ${speciesLink(next.species)}</strong>${lines || "<p>No requirement is listed.</p>"}</div>`);
    walk(next);
  });
  walk(chain);
  if (!steps.length) return '<p class="flavor-text">This Pokémon does not evolve.</p>';
  return `<p class="flavor-text">When more than one method is shown, they come from different games or forms.</p><div class="evolution-steps">${steps.join("")}</div>`;
}

function findWeaknesses(typeRecords) {
  const multipliers = {};
  typeRecords.forEach(({ damage_relations: relations }) => {
    [[relations.double_damage_from, 2], [relations.half_damage_from, 0.5], [relations.no_damage_from, 0]].forEach(([attackers, factor]) => {
      attackers.forEach(({ name }) => { multipliers[name] = (multipliers[name] ?? 1) * factor; });
    });
  });
  return Object.entries(multipliers).filter(([, value]) => value > 1);
}

async function renderWeaknesses(recordsPromise) {
  const target = document.getElementById("weaknesses");
  try {
    const records = await recordsPromise;
    const weaknesses = findWeaknesses(records);
    const groups = [...new Set(weaknesses.map(([, value]) => value))].sort((a, b) => b - a).map(multiplier =>
      `<h4>${multiplier}× damage</h4><div class="type-list">${weaknesses.filter(([, value]) => value === multiplier).map(([name]) => typeBadge(name)).join("")}</div>`
    ).join("");
    target.innerHTML = groups || '<p class="flavor-text">No type deals extra damage to this Pokémon.</p>';
  } catch (error) {
    target.innerHTML = '<p class="flavor-text">Weaknesses could not be loaded. Refresh to try again.</p>';
    console.error(error);
  }
}

function gameColor(version) {
  return `hsl(${Math.round(resourceId(version) * 137.508) % 360}, 68%, 36%)`;
}

function groupEncountersByGame(areas) {
  const games = new Map();
  areas.forEach(({ location_area, version_details }) => {
    const place = { url: location_area.url, name: titleCase(location_area.name.replace(/-area$/, "")) };
    version_details.forEach(({ version, encounter_details }) => {
      if (!games.has(version.name)) games.set(version.name, { version, methods: new Map(), places: new Set() });
      const game = games.get(version.name);
      game.places.add(place.url);
      encounter_details.forEach(detail => {
        const conditions = detail.condition_values.map(value => titleCase(value.name)).join(", ");
        const method = titleCase(detail.method.name) + (conditions ? ` (${conditions})` : "");
        if (!game.methods.has(method)) game.methods.set(method, new Map());
        const places = game.methods.get(method);
        const entry = places.get(place.url) || { ...place, chance: 0 };
        entry.chance += detail.chance;
        places.set(place.url, entry);
      });
    });
  });
  return [...games.values()].sort((a, b) => resourceId(a.version) - resourceId(b.version));
}

function renderGameEncounters({ version, methods, places }, index) {
  const groups = [...methods].map(([method, entries]) => {
    const rows = [...entries.values()]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .map(place => `<li><span class="encounter-name" data-area="${escapeHTML(place.url)}">${escapeHTML(place.name)}</span><span class="chance-pill">${place.chance}%</span></li>`)
      .join("");
    return `<div class="method-group"><h5>${escapeHTML(method)}</h5><ul>${rows}</ul></div>`;
  }).join("");
  return `<details class="game-encounters" style="--game-color:${gameColor(version)}"${index === 0 ? " open" : ""}>
    <summary><strong>${escapeHTML(titleCase(version.name))}</strong><span>${places.size} ${places.size === 1 ? "place" : "places"}</span></summary>
    ${groups}
  </details>`;
}

// Indexes encounter elements once so area resolution updates DOM nodes in O(1) per area.
async function linkEncounters(urls, target, returnTo) {
  const nodesByArea = new Map();
  target.querySelectorAll(".encounter-name").forEach(node => {
    const areaUrl = node.dataset.area;
    if (!nodesByArea.has(areaUrl)) nodesByArea.set(areaUrl, []);
    nodesByArea.get(areaUrl).push(node);
  });

  const uniqueUrls = [...new Set(urls)];
  await mapWithConcurrency(uniqueUrls, 6, async url => {
    try {
      const area = await fetchJSON(url);
      const id = resourceId(area.location);
      (nodesByArea.get(url) || []).forEach(node => {
        node.innerHTML = `<a href="location-details.html?id=${encodeURIComponent(id)}&amp;return=${returnTo}">${escapeHTML(node.textContent)} →</a>`;
      });
    } catch (error) {
      console.warn(`Could not link ${url}`, error);
    }
  });
}

async function renderEncounters(areasPromise, returnTo) {
  const target = document.getElementById("encounters");
  try {
    const areas = await areasPromise;
    if (!areas.length) {
      target.innerHTML = '<p class="flavor-text">No wild encounter locations are listed. This Pokémon may be obtained another way, such as by evolution, trade, or an event.</p>';
      return;
    }
    const games = groupEncountersByGame(areas);
    target.innerHTML = `<p class="flavor-text">Choose a game to see each encounter method, the places, and the chance.</p><div class="game-encounter-grid">${games.map(renderGameEncounters).join("")}</div>`;
    await linkEncounters(areas.map(area => area.location_area.url), target, returnTo);
  } catch (error) {
    target.innerHTML = '<p class="flavor-text">Locations could not be loaded. Refresh to try again.</p>';
    console.error(error);
  }
}

function renderDetails(pokemon, species, evolution) {
  const returnTo = encodeURIComponent(`details.html${window.location.search}`);
  const artwork = escapeHTML(pokemon.sprites.other?.["official-artwork"]?.front_default || pokemon.sprites.front_default || "");
  const types = pokemon.types.map(item => typeBadge(item.type.name)).join("");
  const abilities = pokemon.abilities.length
    ? `<div class="tag-cloud">${pokemon.abilities.map(item => `<a class="info-tag evolution-link" href="ability-details.html?ability=${encodeURIComponent(item.ability.name)}&amp;return=${returnTo}">${escapeHTML(titleCase(item.ability.name))}${item.is_hidden ? " (Hidden)" : ""}</a>`).join("")}</div>`
    : '<p class="flavor-text">No abilities are listed.</p>';
  const moves = buildMoveLinks(pokemon.moves, returnTo);
  const games = pokemon.game_indices.length
    ? `<div class="tag-cloud">${pokemon.game_indices.map(item => `<a class="info-tag evolution-link" href="game-details.html?version=${encodeURIComponent(item.version.name)}&amp;return=${encodeURIComponent(`details.html?id=${pokemon.id}`)}">${escapeHTML(titleCase(item.version.name))} →</a>`).join("")}</div>`
    : '<p class="flavor-text">No game appearances are listed.</p>';
  const heldItems = pokemon.held_items.map(item => item.item.name);
  const eggGroups = species.egg_groups.map(item => item.name);
  const sprites = collectSprites(pokemon.sprites);
  const evolutionNames = [];
  const walkEvolution = node => { evolutionNames.push(node.species.name); node.evolves_to.forEach(walkEvolution); };
  walkEvolution(evolution.chain);
  const gender = species.gender_rate === -1 ? "Genderless" : `${species.gender_rate * 12.5}% female`;
  const facts = `<div class="quick-facts"><div class="fact-box"><span>Height</span><strong>${(pokemon.height / 10).toFixed(1)} m</strong></div><div class="fact-box"><span>Weight</span><strong>${(pokemon.weight / 10).toFixed(1)} kg</strong></div><div class="fact-box"><span>Base XP</span><strong>${pokemon.base_experience ?? "—"}</strong></div></div>`;
  const cry = pokemon.cries?.latest || pokemon.cries?.legacy;
  const cryPlayer = cry ? `<audio class="cries-audio" controls preload="none" src="${escapeHTML(cry)}">Your browser does not support audio playback.</audio>` : '<p class="flavor-text">No cry recording available.</p>';

  pokemonDetail.innerHTML = `<section class="detail-hero"><div class="detail-art"><img src="${artwork}" alt="${escapeHTML(titleCase(pokemon.name))}" decoding="async"></div><div><p class="detail-number">NATIONAL DEX #${String(pokemon.id).padStart(4, "0")}</p><h1 class="detail-title">${escapeHTML(pokemon.name)}</h1><div class="type-list">${types}</div><p class="flavor-text">${escapeHTML(getEnglishFlavor(species))}</p>${facts}</div></section><section class="detail-sections"><article class="info-panel"><h3>Base Stats</h3>${buildStats(pokemon.stats)}<div class="metadata-list">${metadataItem("Total base stats", pokemon.stats.reduce((sum, item) => sum + item.base_stat, 0))}</div></article><article class="info-panel"><h3>Weaknesses</h3><p class="flavor-text">Attack types that deal extra damage, based on its type combination.</p><div id="weaknesses"><p class="flavor-text">Loading...</p></div></article><article class="info-panel"><h3>Evolution Requirements</h3>${buildEvolutionRequirements(evolution.chain, returnTo)}</article><article class="info-panel"><h3>Abilities</h3>${abilities}<h3 style="margin-top:24px">Physical & Species Data</h3><div class="metadata-list">${metadataItem("Species", species.name)}${metadataItem("Shape", species.shape?.name)}${metadataItem("Color", species.color?.name)}${metadataItem("Habitat", species.habitat?.name)}${metadataItem("Growth rate", species.growth_rate?.name)}${metadataItem("Gender", gender)}${metadataItem("Capture rate", species.capture_rate)}${metadataItem("Base happiness", species.base_happiness)}${metadataItem("Hatch counter", species.hatch_counter)}${metadataItem("Order", pokemon.order)}${metadataItem("Default form", pokemon.is_default)}${metadataItem("Baby", species.is_baby)}${metadataItem("Legendary", species.is_legendary)}${metadataItem("Mythical", species.is_mythical)}</div></article><article class="info-panel"><h3>Training & Breeding</h3><div class="metadata-list">${metadataItem("Base experience", pokemon.base_experience)}${metadataItem("Egg groups", eggGroups.join(", "))}${metadataItem("Effort values", pokemon.stats.filter(item => item.effort > 0).map(item => `${item.stat.name}: ${item.effort}`).join(", ") || "None")}${metadataItem("Held items", heldItems.join(", ") || "None")}</div>${buildEvolutionFamily(evolutionNames)}</article><article class="info-panel"><h3>Pokémon Cries</h3>${cryPlayer}<h3 style="margin-top:24px">Game Appearances</h3>${games}</article><article class="info-panel"><h3>Moves (${pokemon.moves.length})</h3>${moves}<p class="flavor-text">Select a move to see its details.</p></article><article class="info-panel"><h3>Forms & Types History</h3>${buildTagCloud(pokemon.forms, item => item.name)}<h3 style="margin-top:20px">Past Types</h3>${buildTagCloud(pokemon.past_types.flatMap(entry => entry.types), item => item.type.name)}</article><article class="info-panel"><h3>Sprites & Artwork</h3><div class="sprite-gallery">${sprites.map(sprite => `<div class="sprite-tile"><img src="${escapeHTML(sprite.url)}" alt="${escapeHTML(titleCase(pokemon.name))}" loading="lazy" decoding="async"><span>${escapeHTML(sprite.label)}</span></div>`).join("")}</div></article><article class="info-panel where-to-find"><h3>Where to Find</h3><div id="encounters"><p class="flavor-text">Loading...</p></div></article></section>`;
  return returnTo;
}

async function initializeDetails() {
  if (!pokemonIdentifier) {
    detailStatus.textContent = "No Pokémon was selected. Return to the Pokédex and choose a Pokémon.";
    signalPageReady();
    return;
  }
  try {
    const pokemon = await fetchJSON(`${API_URL}/pokemon/${encodeURIComponent(pokemonIdentifier.toLowerCase())}`);
    // Starts species, type weaknesses, and wild encounters in parallel as soon as the Pokémon record resolves.
    const speciesPromise = fetchJSON(pokemon.species.url);
    const weaknessesPromise = Promise.all(pokemon.types.map(item => fetchJSON(`${API_URL}/type/${encodeURIComponent(item.type.name)}`)));
    const encountersPromise = fetchJSON(`${API_URL}/pokemon/${pokemon.id}/encounters`);

    const species = await speciesPromise;
    const evolution = await fetchJSON(species.evolution_chain.url);
    const displayName = titleCase(pokemon.name);
    const flavor = getEnglishFlavor(species);
    window.PokeApiHelper.setCanonical("details.html", "id", pokemon.name);
    window.PokeApiHelper.setPageMetadata(
      `${displayName} | Pokédex`,
      flavor.startsWith("No English") ? `${displayName} Pokédex entry with stats, abilities, moves, and evolution.` : flavor,
      pokemon.sprites?.other?.["official-artwork"]?.front_default,
      displayName
    );
    const returnTo = renderDetails(pokemon, species, evolution);
    detailStatus.classList.add("hidden");
    renderWeaknesses(weaknessesPromise);
    renderEncounters(encountersPromise, returnTo);
  } catch (error) {
    detailStatus.textContent = "Unable to load this Pokémon. Check the name or number and try again.";
    console.error(error);
  } finally {
    signalPageReady();
  }
}

initializeDetails();
