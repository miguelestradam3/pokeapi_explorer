// Provides a shared PokéAPI GraphQL client, retryable REST fetcher, persistent cache, and formatting helpers.
(() => {
  const GRAPHQL_URL = "https://graphql.pokeapi.co/v1beta2";
  const CACHE_PREFIX = "pokedex_cache_v1:";
  const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
  const ESCAPE_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const memoryCache = new Map();
  const inFlightRequests = new Map();

  // Browser storage is used only after the visitor accepts it in the consent banner.
  function storageAllowed() {
    try {
      return window.localStorage.getItem("pokedex_storage_choice") === "accepted";
    } catch (error) {
      return false;
    }
  }

  // Evicts oldest cached detail entries first so large catalog caches survive storage pressure.
  function evictCacheEntries() {
    const entries = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key?.startsWith(CACHE_PREFIX)) continue;
      let savedAt = 0;
      try {
        savedAt = JSON.parse(window.localStorage.getItem(key) || "{}").savedAt || 0;
      } catch (error) {
        savedAt = 0;
      }
      const isDetail = key.includes(":detail_");
      entries.push({ key, savedAt, isDetail });
    }

    entries.sort((a, b) => Number(b.isDetail) - Number(a.isDetail) || a.savedAt - b.savedAt);
    const removeCount = Math.max(1, Math.ceil(entries.length * 0.35));
    entries.slice(0, removeCount).forEach(entry => window.localStorage.removeItem(entry.key));
  }

  // Reads a cached value from memory first, then persistent browser storage when still fresh.
  function getCached(key, maxAgeMs = DEFAULT_TTL_MS) {
    const now = Date.now();
    const memoryEntry = memoryCache.get(key);
    if (memoryEntry) {
      if (now - memoryEntry.savedAt <= maxAgeMs) return memoryEntry.data;
      memoryCache.delete(key);
    }

    if (!storageAllowed()) return null;

    try {
      const raw = window.localStorage.getItem(`${CACHE_PREFIX}${key}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.savedAt !== "number" || now - parsed.savedAt > maxAgeMs) {
        window.localStorage.removeItem(`${CACHE_PREFIX}${key}`);
        return null;
      }
      memoryCache.set(key, parsed);
      return parsed.data;
    } catch (error) {
      return null;
    }
  }

  // Saves a value in memory and best-effort persistent storage without failing on storage quotas.
  function setCached(key, data) {
    const entry = { savedAt: Date.now(), data };
    memoryCache.set(key, entry);
    if (!storageAllowed()) return;

    const storageKey = `${CACHE_PREFIX}${key}`;
    const serialized = JSON.stringify(entry);
    try {
      window.localStorage.setItem(storageKey, serialized);
    } catch (error) {
      // Evicts older entries first if browser storage is full, then retries once.
      try {
        evictCacheEntries();
        window.localStorage.setItem(storageKey, serialized);
      } catch (retryError) {
        // Keeps the value in memory when persistent storage is unavailable.
      }
    }
  }

  // Deduplicates identical concurrent requests and optionally caches the resolved payload.
  async function loadWithCache(cacheKey, loader, { maxAgeMs = DEFAULT_TTL_MS } = {}) {
    if (cacheKey) {
      const cached = getCached(cacheKey, maxAgeMs);
      if (cached !== null) return cached;
      if (inFlightRequests.has(cacheKey)) return inFlightRequests.get(cacheKey);
    }

    const request = Promise.resolve()
      .then(loader)
      .then(result => {
        if (cacheKey && result !== undefined && result !== null) setCached(cacheKey, result);
        return result;
      })
      .finally(() => {
        if (cacheKey) inFlightRequests.delete(cacheKey);
      });

    if (cacheKey) inFlightRequests.set(cacheKey, request);
    return request;
  }

  // Executes a single PokéAPI GraphQL query with a timeout so callers can fall back to REST quickly.
  async function queryGraphQL(query, variables = {}, { timeoutMs = 15000 } = {}) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const response = await fetch(GRAPHQL_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
        signal: controller?.signal
      });
      if (!response.ok) throw new Error(`PokéAPI GraphQL request failed (${response.status})`);
      const payload = await response.json();
      if (payload.errors?.length) {
        throw new Error(payload.errors.map(error => error.message).join("; "));
      }
      return payload.data;
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    }
  }

  // Fetches JSON from a REST URL and retries transient rate-limit or server errors.
  async function fetchJSON(url, { attempts = 3 } = {}) {
    let lastError;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const response = await fetch(url);
        if (response.status === 429 || response.status >= 500) {
          const retryAfter = Number(response.headers.get("Retry-After"));
          const delay = Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : 400 * 2 ** attempt;
          throw Object.assign(new Error(`PokéAPI request failed (${response.status})`), {
            retryable: true,
            delay
          });
        }
        if (!response.ok) throw new Error(`PokéAPI request failed (${response.status})`);
        return await response.json();
      } catch (error) {
        lastError = error;
        const canRetry = error.retryable || error instanceof TypeError;
        if (!canRetry || attempt === attempts - 1) break;
        await new Promise(resolve => window.setTimeout(resolve, error.delay || 400 * 2 ** attempt));
      }
    }
    throw lastError || new Error("Unable to reach PokéAPI.");
  }

  // Runs async work over an array while keeping concurrent network requests bounded.
  async function mapWithConcurrency(items, limit, callback) {
    const results = new Array(items.length);
    let nextIndex = 0;
    const workerCount = Math.max(1, Math.min(limit, items.length));

    async function worker() {
      while (nextIndex < items.length) {
        const index = nextIndex++;
        results[index] = await callback(items[index], index);
      }
    }

    if (items.length) {
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }
    return results;
  }

  // Formats PokéAPI hyphenated slugs as readable title-cased labels.
  function titleCase(value = "") {
    return String(value).replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
  }

  // Escapes HTML special characters before inserting API text into templates.
  function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, character => ESCAPE_MAP[character]);
  }

  // Replaces PokéAPI inline reference markup and $effect_chance placeholders.
  function cleanMarkup(text = "", effectChance) {
    return String(text)
      .replace(/\[([^\]]*)\]\{[^:}]+:([^}]+)\}/g, (match, label, name) => label || titleCase(name))
      .replace(/\$effect_chance/g, effectChance ?? "")
      .replace(/\s+/g, " ");
  }

  // Extracts the numeric ID from a PokéAPI resource object or URL.
  function resourceId(urlOrResource) {
    const url = typeof urlOrResource === "string" ? urlOrResource : urlOrResource?.url || "";
    const match = url.match(/\/(\d+)\/?$/);
    return match ? Number(match[1]) : 0;
  }

  // Formats a generation slug (e.g. "generation-iii") as "Generation III".
  function generationLabel(value = "") {
    return value ? `Generation ${value.replace("generation-", "").toUpperCase()}` : "Unknown generation";
  }

  // Coalesces rapid input events (such as live typing) without delaying initial renders.
  function debounce(callback, delayMs = 120) {
    let timerId = null;
    return (...args) => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        callback(...args);
      }, delayMs);
    };
  }

  // Marks initial page data as ready even if navigation.js runs after a fast cached load.
  function signalPageReady() {
    window.__pokePageDataReady = true;
    window.dispatchEvent(new Event("page-data-ready"));
  }

  // Keeps the browser title and social metadata aligned with the record on screen.
  function summarize(value) {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    if (text.length <= 160) return text;
    const clipped = text.slice(0, 157);
    const lastSpace = clipped.lastIndexOf(" ");
    return `${(lastSpace > 80 ? clipped.slice(0, lastSpace) : clipped).trim()}...`;
  }

  function setPageMetadata(title, description, image, imageName) {
    if (title) document.title = title;
    const summary = summarize(description);
    const updates = [
      ['meta[name="description"]', summary],
      ['meta[property="og:title"]', title],
      ['meta[property="og:description"]', summary],
      ['meta[name="twitter:title"]', title],
      ['meta[name="twitter:description"]', summary],
      ['meta[name="keywords"]', title && `${title.split(" | ")[0]}, Pokémon, Pokédex`],
      ['meta[property="og:image"]', image],
      ['meta[name="twitter:image"]', image],
      ['meta[property="og:image:alt"]', image && imageName]
    ];
    updates.forEach(([selector, value]) => {
      if (!value) return;
      const element = document.head.querySelector(selector);
      if (element) element.setAttribute("content", value);
    });
  }

  // Gives each detail record one preferred address, leaving out extras such as the return link.
  const SITE_URL = "https://miguelestradam3.github.io/pokeapi_explorer/";
  function setCanonical(page, parameter, value) {
    const url = `${SITE_URL}${page}?${parameter}=${encodeURIComponent(value)}`;
    const add = (tag, attributes) => document.head.appendChild(Object.assign(document.createElement(tag), attributes));
    const link = document.head.querySelector('link[rel="canonical"]') || add("link", { rel: "canonical" });
    link.href = url;
    let meta = document.head.querySelector('meta[property="og:url"]');
    if (!meta) {
      meta = add("meta", {});
      meta.setAttribute("property", "og:url");
    }
    meta.content = url;
  }

  window.PokeApiHelper = {
    setCanonical,
    getCached,
    setCached,
    loadWithCache,
    queryGraphQL,
    fetchJSON,
    mapWithConcurrency,
    titleCase,
    escapeHTML,
    cleanMarkup,
    resourceId,
    generationLabel,
    debounce,
    signalPageReady,
    setPageMetadata
  };
})();
