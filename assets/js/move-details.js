// Uses PokéAPI to retrieve the record for a single move.
const API_URL = "https://pokeapi.co/api/v2";
const { titleCase, escapeHTML, cleanMarkup, resourceId, loadWithCache, signalPageReady } = window.PokeApiHelper;

const moveDetail = document.getElementById("moveDetail");
const moveDetailStatus = document.getElementById("moveDetailStatus");
const moveParams = new URLSearchParams(window.location.search);
const moveIdentifier = moveParams.get("move");
const returnUrl = moveParams.get("return");
const backLink = document.querySelector(".back-link");

if (returnUrl) {
  try {
    const parsedReturnUrl = new URL(returnUrl, window.location.href);
    if (parsedReturnUrl.origin === window.location.origin && parsedReturnUrl.pathname.endsWith("/details.html")) {
      backLink.href = parsedReturnUrl.href;
      backLink.textContent = "← Back to Pokémon details";
    } else if (parsedReturnUrl.origin === window.location.origin && parsedReturnUrl.pathname.endsWith("/moves.html")) {
      backLink.href = parsedReturnUrl.href;
      backLink.textContent = "← Back to moves";
    } else if (parsedReturnUrl.origin === window.location.origin && parsedReturnUrl.pathname.endsWith("/game-details.html")) {
      backLink.href = parsedReturnUrl.href;
      backLink.textContent = "← Back to game details";
    }
  } catch (error) {
    // Uses the default Pokédex link if the supplied return URL is invalid.
  }
}

function trimResponse(data) {
  delete data.learned_by_pokemon;
  return data;
}

function fetchJSON(url) {
  return loadWithCache(`detail_v1:${url}`, async () => trimResponse(await window.PokeApiHelper.fetchJSON(url)));
}

function metadataItem(label, value) {
  return `<div class="metadata-item"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value ?? "Not listed")}</strong></div>`;
}

function getEffect(move) {
  const entry = move.effect_entries?.find(item => item.language.name === "en");
  return entry ? cleanMarkup(entry.effect, move.effect_chance) : "No English effect description is available.";
}

function getFlavor(move) {
  const entry = move.flavor_text_entries?.filter(item => item.language.name === "en").pop();
  return entry ? entry.flavor_text.replace(/\s+/g, " ") : "No English in-game description is available.";
}

function battleData(meta) {
  if (!meta) return '<p class="flavor-text">No battle data is listed for this move.</p>';
  const hits = meta.min_hits ? `${meta.min_hits}–${meta.max_hits}` : "1";
  return `<div class="metadata-list">${metadataItem("Category", titleCase(meta.category?.name))}${metadataItem("Ailment", titleCase(meta.ailment?.name))}${metadataItem("Ailment chance", `${meta.ailment_chance}%`)}${metadataItem("Flinch chance", `${meta.flinch_chance}%`)}${metadataItem("Stat change chance", `${meta.stat_chance}%`)}${metadataItem("Critical hit bonus", meta.crit_rate)}${metadataItem("Hits", hits)}${metadataItem("Drain / recoil", `${meta.drain}%`)}${metadataItem("Healing", `${meta.healing}%`)}</div>`;
}

function panel(title, body, extraClass = "") {
  return `<article class="info-panel ${extraClass}"><h3>${escapeHTML(title)}</h3>${body}</article>`;
}

function emptyNote(message) {
  return `<p class="flavor-text">${escapeHTML(message)}</p>`;
}

function english(entries, property) {
  return entries?.find(item => item.language.name === "en")?.[property]?.replace(/\s+/g, " ");
}

function languageName(code) {
  const special = { "ja-hrkt": "Japanese (kana)", "ja-roma": "Japanese (romaji)", "roomaji": "Japanese (romaji)", "zh-hans": "Chinese (Simplified)", "zh-hant": "Chinese (Traditional)" };
  if (special[code.toLowerCase()]) return special[code.toLowerCase()];
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code);
  } catch (error) {
    return code;
  }
}

function pastValues(move) {
  if (!move.past_values?.length) return emptyNote("No past value changes are recorded.");
  return move.past_values.map(past => {
    const tiles = [
      ["Power", past.power],
      ["Accuracy", past.accuracy == null ? null : `${past.accuracy}%`],
      ["PP", past.pp],
      ["Effect chance", past.effect_chance == null ? null : `${past.effect_chance}%`],
      ["Type", past.type ? titleCase(past.type.name) : null],
      ["Effect", english(past.effect_entries, "effect")?.replace(/\$effect_chance/g, past.effect_chance ?? move.effect_chance ?? "")]
    ].filter(([, value]) => value != null).map(([label, value]) => metadataItem(label, value)).join("");
    return `<h4>Before ${escapeHTML(titleCase(past.version_group.name))}</h4><div class="metadata-list">${tiles}</div>`;
  }).join("");
}

function effectChanges(move) {
  if (!move.effect_changes?.length) return emptyNote("No effect changes are recorded.");
  return move.effect_changes.map(change => `<h4>${escapeHTML(titleCase(change.version_group.name))}</h4><p class="flavor-text">${escapeHTML(english(change.effect_entries, "effect") || "No English description is available.")}</p>`).join("");
}

function flavorHistory(move) {
  const entries = move.flavor_text_entries?.filter(item => item.language.name === "en") || [];
  if (!entries.length) return emptyNote("No English in-game descriptions are available.");
  return `<div class="move-scroll" tabindex="0"><div class="metadata-list">${entries.map(item => `<div class="metadata-item"><span>${escapeHTML(titleCase(item.version_group.name))}</span><p>${escapeHTML(item.flavor_text.replace(/\s+/g, " "))}</p></div>`).join("")}</div></div>`;
}

function otherNames(move) {
  if (!move.names?.length) return emptyNote("No translated names are listed.");
  return `<div class="metadata-list">${move.names.map(item => metadataItem(languageName(item.language.name), item.name)).join("")}</div>`;
}

function contestCombos(move) {
  const rows = [];
  [["normal", "Contest"], ["super", "Super contest"]].forEach(([key, label]) => {
    [["use_before", "use before this move"], ["use_after", "use after this move"]].forEach(([direction, text]) => {
      const moves = move.contest_combos?.[key]?.[direction];
      if (moves?.length) rows.push(`<h4>${label}: ${text}</h4><div class="tag-cloud">${moves.map(item => `<a class="info-tag evolution-link" href="${escapeHTML(moveLink(item.name))}">${escapeHTML(titleCase(item.name))}</a>`).join("")}</div>`);
    });
  });
  return rows.join("") || emptyNote("No contest combos are listed.");
}

function moveLink(name) {
  const params = new URLSearchParams({ move: name });
  if (returnUrl) params.set("return", returnUrl);
  return `move-details.html?${params}`;
}

async function fillPanel(id, loader) {
  const target = document.getElementById(id);
  try {
    target.innerHTML = await loader();
  } catch (error) {
    target.innerHTML = emptyNote("This information could not be loaded. Refresh to try again.");
    console.error(error);
  }
}

async function loadMachines(move) {
  if (!move.machines?.length) return emptyNote("No TM, HM, or TR teaches this move.");
  const entries = [...move.machines].sort((a, b) => resourceId(a.version_group) - resourceId(b.version_group));
  const machines = await Promise.all(entries.map(entry => fetchJSON(entry.machine.url)));
  return `<div class="metadata-list">${machines.map((machine, index) => metadataItem(titleCase(entries[index].version_group.name), machine.item.name.toUpperCase())).join("")}</div>`;
}

async function loadContest(move) {
  const [contest, superContest] = await Promise.all([move.contest_effect, move.super_contest_effect].map(resource => resource ? fetchJSON(resource.url) : null));
  if (!move.contest_type && !contest && !superContest) return emptyNote("No contest data is listed for this move.");
  const tiles = [
    ["Contest type", move.contest_type ? titleCase(move.contest_type.name) : null],
    ["Contest appeal", contest?.appeal],
    ["Contest jam", contest?.jam],
    ["Super contest appeal", superContest?.appeal]
  ].map(([label, value]) => metadataItem(label, value)).join("");
  const notes = [
    ["Contest", english(contest?.effect_entries, "effect") || english(contest?.flavor_text_entries, "flavor_text")],
    ["Super contest", english(superContest?.flavor_text_entries, "flavor_text")]
  ].filter(([, text]) => text).map(([label, text]) => `<h4>${label}</h4><p class="flavor-text">${escapeHTML(text)}</p>`).join("");
  return `<div class="metadata-list">${tiles}</div>${notes}`;
}

async function loadEffectiveness(move) {
  if (move.damage_class?.name === "status") return emptyNote("Status moves deal no direct damage, so type effectiveness on damage does not apply.");
  const { damage_relations: relations } = await fetchJSON(`${API_URL}/type/${encodeURIComponent(move.type.name)}`);
  const groups = [["Super effective (2×)", relations.double_damage_to], ["Not very effective (½×)", relations.half_damage_to], ["No effect (0×)", relations.no_damage_to]]
    .filter(([, types]) => types.length)
    .map(([label, types]) => `<h4>${label}</h4><div class="type-list">${types.map(item => `<span class="type-badge type-${escapeHTML(item.name)}">${escapeHTML(item.name)}</span>`).join("")}</div>`)
    .join("");
  return `${groups}<p class="flavor-text">All other types take normal damage (1×).</p>`;
}

async function populateMoveIndex(indexPromise, currentName) {
  try {
    const { results } = await indexPromise;
    document.getElementById("moveNames").innerHTML = results.map(item => `<option value="${escapeHTML(titleCase(item.name))}"></option>`).join("");
    if (!currentName) return;
    const index = results.findIndex(item => item.name === currentName);
    if (index === -1) return;
    const pagerLink = (item, label) => item ? `<a class="info-tag evolution-link" href="${escapeHTML(moveLink(item.name))}">${escapeHTML(label(titleCase(item.name)))}</a>` : "<span></span>";
    document.getElementById("movePager").innerHTML = pagerLink(results[index - 1], name => `← ${name}`) + pagerLink(results[index + 1], name => `${name} →`);
  } catch (error) {
    console.error(error);
  }
}

document.getElementById("moveSearch").addEventListener("submit", event => {
  event.preventDefault();
  const name = document.getElementById("moveSearchInput").value.trim().toLowerCase().replace(/\s+/g, "-");
  if (!name) return;
  const href = moveLink(name);
  if (window.navigateWithLoader) window.navigateWithLoader(href, `Loading ${titleCase(name)}...`);
  else window.location.href = href;
});

function renderMove(move) {
  const englishName = move.names?.find(entry => entry.language.name === "en")?.name || titleCase(move.name);
  const type = move.type.name;
  const statChanges = move.stat_changes?.length
    ? `<h3 style="margin-top:24px">Stat Changes</h3><div class="metadata-list">${move.stat_changes.map(item => metadataItem(titleCase(item.stat.name), item.change > 0 ? `+${item.change}` : item.change)).join("")}</div>`
    : "";

  moveDetail.innerHTML = `
    <section class="info-panel" style="margin-bottom:24px">
      <p class="detail-number">MOVE #${escapeHTML(move.id)}</p>
      <h1 class="detail-title">${escapeHTML(englishName)}</h1>
      <div class="type-list"><span class="type-badge type-${escapeHTML(type)}">${escapeHTML(type)}</span></div>
      <p class="flavor-text">${escapeHTML(getFlavor(move))}</p>
      <div class="quick-facts">
        <div class="fact-box"><span>Power</span><strong>${escapeHTML(move.power ?? "—")}</strong></div>
        <div class="fact-box"><span>Accuracy</span><strong>${move.accuracy == null ? "—" : `${escapeHTML(move.accuracy)}%`}</strong></div>
        <div class="fact-box"><span>PP</span><strong>${escapeHTML(move.pp ?? "—")}</strong></div>
      </div>
    </section>
    <section class="detail-sections">
      ${panel("Effect", `<p class="flavor-text">${escapeHTML(getEffect(move))}</p>${english(move.effect_entries, "short_effect") ? `<h4>In short</h4><p class="flavor-text">${escapeHTML(english(move.effect_entries, "short_effect").replace(/\$effect_chance/g, move.effect_chance ?? ""))}</p>` : ""}${statChanges}`)}
      ${panel("Move Information", `<div class="metadata-list">${metadataItem("Damage class", titleCase(move.damage_class?.name))}${metadataItem("Target", titleCase(move.target?.name))}${metadataItem("Priority", move.priority)}${metadataItem("Effect chance", move.effect_chance == null ? null : `${move.effect_chance}%`)}${metadataItem("Generation", move.generation?.name.replace("generation-", "").toUpperCase())}${metadataItem("API identifier", move.name)}</div>`)}
      ${panel("Battle Data", battleData(move.meta))}
      ${panel("Type Effectiveness", `<div id="moveEffectiveness">${emptyNote("Loading...")}</div>`)}
      ${panel("TMs, HMs & TRs", `<div id="moveMachines">${emptyNote("Loading...")}</div>`)}
      ${panel("Contests", `<div id="moveContest">${emptyNote("Loading...")}</div>`)}
      ${panel("Contest Combos", contestCombos(move))}
      ${panel("Past Values", pastValues(move))}
      ${panel("Effect Changes", effectChanges(move))}
      ${panel("Names in Other Languages", otherNames(move))}
      ${panel("Descriptions by Game", flavorHistory(move), "move-wide")}
    </section>`;
  window.PokeApiHelper.setCanonical("move-details.html", "move", move.name);
  window.PokeApiHelper.setPageMetadata(
    `${englishName} | Move Details | Pokédex`,
    `${englishName}, a ${titleCase(move.type?.name || "")}-type Pokémon move: power, accuracy, PP, effect and type effectiveness.`
  );
  fillPanel("moveEffectiveness", () => loadEffectiveness(move));
  fillPanel("moveMachines", () => loadMachines(move));
  fillPanel("moveContest", () => loadContest(move));
}

async function initializeMoveDetails() {
  // Starts fetching move autocomplete options in parallel with the move record.
  const moveIndexPromise = fetchJSON(`${API_URL}/move?limit=2000`);

  if (!moveIdentifier) {
    moveDetailStatus.textContent = "No move was selected. Open a Pokémon profile and choose one of its moves.";
    signalPageReady();
    populateMoveIndex(moveIndexPromise);
    return;
  }
  try {
    const move = await fetchJSON(`${API_URL}/move/${encodeURIComponent(moveIdentifier.toLowerCase())}`);
    renderMove(move);
    moveDetailStatus.classList.add("hidden");
    populateMoveIndex(moveIndexPromise, move.name);
  } catch (error) {
    moveDetailStatus.textContent = "Unable to load this move. Check the move name or try again later.";
    console.error(error);
    populateMoveIndex(moveIndexPromise);
  } finally {
    signalPageReady();
  }
}

initializeMoveDetails();
