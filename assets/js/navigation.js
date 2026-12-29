// Every page shares this list, so a link added here appears in both the header and the footer.
// A group with "pages" becomes a header dropdown.
const SITE_LINKS = [
  { id: "pokemon", label: "Pokémon", pages: [["index.html", "Pokédex"], ["evolutions.html", "Evolutions"], ["legendary.html", "Legendary &amp; Mythical"]] },
  { id: "battle", label: "Moves &amp; Abilities", pages: [["moves.html", "Moves"], ["abilities.html", "Abilities"]] },
  { id: "world", label: "World", pages: [["games.html", "By game"], ["locations.html", "Locations"], ["items.html", "Items"]] },
  { href: "about.html", label: "About" }
];
const API_DOCS_LINK = '<a href="https://pokeapi.co/docs/v2" rel="noopener" target="_blank">API Docs &nearrow;</a>';

// Builds the header navigation inside each page's empty <nav>.
function buildHeaderNavigation() {
  const nav = document.querySelector(".site-nav");
  const active = nav.dataset.active;
  const link = (href, label) => `<a href="${href}"${href === active ? ' class="active" aria-current="page"' : ""}>${label}</a>`;
  const items = SITE_LINKS.map(({ id, label, href, pages }) => {
    if (!pages) return `<li>${link(href, label)}</li>`;
    const current = pages.some(([page]) => page === active) ? " is-current" : "";
    return `<li class="has-submenu${current}">
      <div class="submenu-head">
        <button aria-controls="${id}Menu" aria-expanded="false" class="submenu-toggle" type="button">${label} <span aria-hidden="true" class="menu-caret"></span></button>
      </div>
      <ul class="submenu" id="${id}Menu">${pages.map(page => `<li>${link(...page)}</li>`).join("")}</ul>
    </li>`;
  });
  nav.innerHTML = `
    <button aria-controls="mainNavigation" aria-expanded="false" aria-label="Open menu" class="menu-button" type="button"><span aria-hidden="true" class="menu-bars"></span></button>
    <ul class="menu-list" id="mainNavigation">${items.join("")}<li>${API_DOCS_LINK}</li></ul>`;
}

// Fills the footer's Explore column from the same list.
function buildFooterLinks() {
  const column = document.querySelector(".footer-column");
  const links = SITE_LINKS.flatMap(group => group.pages || [[group.href, group.label]]);
  column?.insertAdjacentHTML("beforeend", links.map(([href, label]) => `<a href="${href}">${label}</a>`).join("") + API_DOCS_LINK);
}

const LEGAL_LINKS = [
  ["privacy.html", "Privacy Policy"],
  ["terms.html", "Terms and Conditions"],
  ["cookies.html", "Cookie Policy"],
  ["disclaimer.html", "Disclaimer"],
  ["copyright.html", "Copyright and Takedown"],
  ["accessibility.html", "Accessibility"]
];

// Adds the legal pages, and a way to reopen the storage choice, to the bottom of every footer.
function buildLegalLinks() {
  const bottom = document.querySelector(".footer-bottom");
  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  bottom?.insertAdjacentHTML("beforeend", `<nav aria-label="Legal" class="footer-legal">${LEGAL_LINKS.map(([href, label]) => `<a href="${href}"${href === currentPage ? ' aria-current="page"' : ""}>${label}</a>`).join("")}<button type="button" class="consent-settings">Cookie settings</button></nav>
    <span class="footer-disclaimer">Unofficial fan project. Not affiliated with or endorsed by Nintendo, Game Freak, Creatures Inc., or The Pok&eacute;mon Company.</span>`);
}

// Asks before anything besides the answer itself is saved in the browser.
function setUpStorageConsent() {
  const banner = document.createElement("section");
  banner.className = "consent-banner";
  banner.setAttribute("aria-label", "Cookie consent");
  banner.innerHTML = `<p>May we save Pok&eacute;mon data in your browser so pages load faster? We use no tracking or advertising cookies. <a href="cookies.html">Cookie Policy</a></p>
    <div class="consent-actions"><button type="button" data-consent="accepted">Accept</button><button type="button" data-consent="rejected">Reject</button></div>`;
  document.body.appendChild(banner);

  const readChoice = () => {
    try { return window.localStorage.getItem("pokedex_storage_choice"); } catch (error) { return null; }
  };
  const showChoice = choice => {
    const state = document.getElementById("consentState");
    if (state) {
      state.dataset.choice = choice === "accepted" || choice === "rejected" ? choice : "unset";
      state.textContent = choice === "accepted" ? "You accepted saved data." : choice === "rejected" ? "You rejected saved data." : "You have not chosen yet. Nothing is being saved.";
    }
    document.querySelectorAll(".legal-consent-panel [data-consent]").forEach(button => {
      const selected = button.dataset.consent === choice;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  };
  banner.hidden = Boolean(readChoice());
  showChoice(readChoice());

  document.addEventListener("click", event => {
    if (event.target.closest(".consent-settings")) {
      banner.hidden = false;
      banner.querySelector("button").focus();
      return;
    }
    const choice = event.target.closest("[data-consent]")?.dataset.consent;
    if (!choice) return;
    try {
      window.localStorage.setItem("pokedex_storage_choice", choice);
      if (choice === "rejected") {
        Object.keys(window.localStorage)
          .filter(key => key.startsWith("pokedex_cache_v1:"))
          .forEach(key => window.localStorage.removeItem(key));
      }
    } catch (error) {
      // Storage is blocked by the browser, so nothing can be saved either way.
    }
    banner.hidden = true;
    showChoice(choice);
  });
}

buildHeaderNavigation();
buildFooterLinks();
buildLegalLinks();
setUpStorageConsent();

// Controls the header navigation and its dropdowns.
const navigationToggle = document.querySelector(".menu-button");
const mainNavigation = document.getElementById("mainNavigation");
const pageLoader = document.getElementById("pageLoader");

// Adds a floating link that returns visitors to the top of the current page.
const backToTopLink = document.createElement("a");
backToTopLink.className = "back-to-top";
backToTopLink.href = "#top";
backToTopLink.setAttribute("aria-label", "Back to top");
backToTopLink.title = "Back to top";
backToTopLink.innerHTML = '<span aria-hidden="true">↑</span>';
document.body.appendChild(backToTopLink);

// Shows the floating link after scrolling down and hides it near the page top.
function updateBackToTopVisibility() {
  backToTopLink.classList.toggle("is-visible", window.scrollY > 280);
}

window.addEventListener("scroll", updateBackToTopVisibility, { passive: true });
updateBackToTopVisibility();

// Adds a consistent row of social and credential links to every page footer.
const footerContent = document.querySelector(".footer-content");
if (footerContent) {
  const socialRow = document.createElement("section");
  socialRow.className = "footer-social-row";
  socialRow.setAttribute("aria-label", "Social and credential links");
  socialRow.innerHTML = `
    <p class="footer-social-label">Connect</p>
    <div class="footer-social-links">
      <a class="footer-social-link social-github" href="https://github.com/miguelestradam3" target="_blank" rel="noopener" aria-label="GitHub">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.4a10.6 10.6 0 0 0-3.35 20.66c.53.1.73-.23.73-.51v-1.84c-2.97.65-3.6-1.26-3.6-1.26-.48-1.24-1.18-1.57-1.18-1.57-.97-.66.08-.65.08-.65 1.07.07 1.63 1.1 1.63 1.1.95 1.62 2.48 1.15 3.08.88.1-.68.37-1.15.67-1.42-2.37-.27-4.86-1.18-4.86-5.25 0-1.16.42-2.1 1.1-2.84-.11-.27-.48-1.35.1-2.8 0 0 .9-.29 2.92 1.08a10.16 10.16 0 0 1 5.32 0c2.02-1.37 2.92-1.08 2.92-1.08.58 1.45.21 2.53.1 2.8.68.74 1.09 1.68 1.09 2.84 0 4.08-2.49 4.98-4.87 5.25.38.33.72.98.72 1.98v2.94c0 .28.2.62.74.51A10.6 10.6 0 0 0 12 1.4Z"/></svg>
        <span>GitHub</span>
      </a>
      <a class="footer-social-link social-linkedin" href="https://www.linkedin.com/in/miguel-estrada-46ba46367/" target="_blank" rel="noopener" aria-label="LinkedIn">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.35V9h3.414v1.561h.049c.476-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124ZM7.119 20.452H3.554V9h3.565v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z"/></svg>
        <span>LinkedIn</span>
      </a>
      <a class="footer-social-link social-credly" href="https://www.credly.com/users/miguel-estrada.5cb68721" target="_blank" rel="noopener" aria-label="Credly">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.4 15 3l3.4-.1 1.6 3 3 1.6-.1 3.4 1.1 3.1-2.1 2.7-.7 3.3-3.3.7-2.7 2.1-3.1-1.1-3.1 1.1-2.7-2.1-3.3-.7-.7-3.3L.2 14l1.1-3.1-.1-3.4 3-1.6 1.6-3L9.2 3z" transform="translate(1 0) scale(.92)"/><path d="m8 12.2 2.5 2.5 5.7-5.8" fill="none" stroke="#050505" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>
        <span>Credly</span>
      </a>
    </div>`;
  footerContent.appendChild(socialRow);
}

const PAGE_LOADER_MESSAGES = {
  "index.html": "Loading Pok\u00e9dex...",
  "details.html": "Loading Pok\u00e9mon details...",
  "moves.html": "Loading moves...",
  "move-details.html": "Loading move details...",
  "abilities.html": "Loading abilities...",
  "ability-details.html": "Loading ability details...",
  "items.html": "Loading items...",
  "item-details.html": "Loading item details...",
  "games.html": "Loading game data...",
  "game-details.html": "Loading game details...",
  "locations.html": "Loading locations...",
  "location-details.html": "Loading location details...",
  "evolutions.html": "Loading evolution data...",
  "legendary.html": "Loading Legendary and Mythical Pok\u00e9mon...",
  "about.html": "Loading About & Credits...",
  "privacy.html": "Loading Privacy Policy...",
  "terms.html": "Loading Terms and Conditions...",
  "cookies.html": "Loading Cookie Policy...",
  "disclaimer.html": "Loading Disclaimer...",
  "copyright.html": "Loading Copyright and Takedown...",
  "accessibility.html": "Loading Accessibility..."
};

// Picks a contextual loading label for the target page during cross-page requests.
function getLoaderMessageForUrl(url) {
  const fileName = url.pathname.split("/").pop() || "index.html";
  return PAGE_LOADER_MESSAGES[fileName] || "Loading page...";
}

// Hides the shared loading screen and restores page scrolling.
window.hidePageLoader = function () {
  if (!pageLoader) return;
  pageLoader.classList.add("is-hidden");
  pageLoader.setAttribute("aria-hidden", "true");
  document.body.classList.remove("page-loading");
};

// Shows the shared loading screen again for a new round of initial data loading or navigation.
window.showPageLoader = function (message) {
  if (!pageLoader) return;
  const status = pageLoader.querySelector("p");
  if (message && status) status.textContent = message;
  pageLoader.setAttribute("aria-hidden", "false");
  pageLoader.classList.remove("is-hidden");
  document.body.classList.add("page-loading");
};

// Shows the loading screen before programmatic navigation to another page.
window.navigateWithLoader = function (href, message) {
  try {
    const targetUrl = new URL(href, window.location.href);
    window.showPageLoader(message || getLoaderMessageForUrl(targetUrl));
    window.location.href = targetUrl.href;
  } catch (error) {
    window.location.href = href;
  }
};

// Static pages are ready after browser resources load; data pages signal readiness after their API work.
if (document.body.dataset.loadingMode === "static") {
  if (document.readyState === "complete") window.hidePageLoader();
  else window.addEventListener("load", window.hidePageLoader, { once: true });
} else {
  window.addEventListener("page-data-ready", window.hidePageLoader, { once: true });
  if (window.__pokePageDataReady) window.hidePageLoader();
}

// Ensures Back/Forward cache restores never leave the loading overlay visible.
window.addEventListener("pageshow", event => {
  if (event.persisted || document.body.dataset.loadingMode === "static" || window.__pokePageDataReady) {
    window.hidePageLoader();
  }
});

// Displays the shared loading screen as soon as a visitor requests another internal page.
document.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest("a[href]");
  if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;

  try {
    const targetUrl = new URL(link.href, window.location.href);
    if (targetUrl.origin !== window.location.origin) return;
    if (targetUrl.pathname === window.location.pathname && targetUrl.search === window.location.search) return;
    window.showPageLoader(getLoaderMessageForUrl(targetUrl));
  } catch (error) {
    // Ignores malformed or non-URL links such as javascript: or mailto:.
  }
});

// Opens or closes the phone menu and keeps its accessible state in sync.
function setNavigationOpen(isOpen) {
  navigationToggle.setAttribute("aria-expanded", String(isOpen));
  navigationToggle.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
  mainNavigation.classList.toggle("is-open", isOpen);
}

// Opens or closes one dropdown group.
function setSubmenuOpen(group, isOpen) {
  group.classList.toggle("is-open", isOpen);
  group.querySelector(".submenu-toggle").setAttribute("aria-expanded", String(isOpen));
}

const submenuGroups = document.querySelectorAll(".has-submenu");
const desktopLayout = window.matchMedia("(min-width: 861px)");

function closeSubmenus(except) {
  submenuGroups.forEach(group => {
    if (group !== except) setSubmenuOpen(group, false);
  });
}

submenuGroups.forEach(group => {
  // On a computer, pointing at a group opens it.
  group.addEventListener("pointerenter", event => {
    if (event.pointerType !== "mouse" || !desktopLayout.matches) return;
    closeSubmenus(group);
    setSubmenuOpen(group, true);
  });
  group.addEventListener("pointerleave", event => {
    if (event.pointerType === "mouse" && desktopLayout.matches) setSubmenuOpen(group, false);
  });

  // Tapping, clicking, or pressing Enter on the arrow works everywhere.
  group.querySelector(".submenu-toggle").addEventListener("click", event => {
    const hovering = desktopLayout.matches && event.pointerType === "mouse";
    const isOpen = hovering || !group.classList.contains("is-open");
    if (desktopLayout.matches) closeSubmenus(group);
    setSubmenuOpen(group, isOpen);
  });
});

function closeNavigation() {
  setNavigationOpen(false);
  closeSubmenus();
}

navigationToggle.addEventListener("click", () => {
  setNavigationOpen(navigationToggle.getAttribute("aria-expanded") !== "true");
});

// Closes everything after a link is followed, or when the visitor clicks or tabs elsewhere.
mainNavigation.addEventListener("click", event => {
  if (event.target.closest("a")) closeNavigation();
});
["click", "focusin"].forEach(type => document.addEventListener(type, event => {
  if (!event.target.closest(".site-nav")) closeNavigation();
  else if (desktopLayout.matches) closeSubmenus(event.target.closest(".has-submenu"));
}));

// Escape closes the open dropdown or menu and returns focus to its button.
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  const openGroup = document.querySelector(".has-submenu.is-open");
  if (openGroup) {
    setSubmenuOpen(openGroup, false);
    if (openGroup.contains(document.activeElement)) openGroup.querySelector(".submenu-toggle").focus();
  } else if (navigationToggle.getAttribute("aria-expanded") === "true") {
    setNavigationOpen(false);
    navigationToggle.focus();
  }
});

// Starts from a closed menu when the window switches between phone and computer widths.
desktopLayout.addEventListener("change", closeNavigation);
