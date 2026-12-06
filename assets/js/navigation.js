// Controls the compact navigation dropdown used on phone-sized screens.
const navigationToggle = document.querySelector(".nav-toggle");
const mainNavigation = document.getElementById("mainNavigation");
const pageLoader = document.getElementById("pageLoader");

// Hides the shared loading screen and restores page scrolling.
window.hidePageLoader = function () {
  if (!pageLoader) return;
  pageLoader.classList.add("is-hidden");
  pageLoader.setAttribute("aria-hidden", "true");
  document.body.classList.remove("page-loading");
};

// Shows the shared loading screen again for a new round of initial data loading.
window.showPageLoader = function (message) {
  if (!pageLoader) return;
  const status = pageLoader.querySelector("p");
  if (message && status) status.textContent = message;
  pageLoader.setAttribute("aria-hidden", "false");
  pageLoader.classList.remove("is-hidden");
  document.body.classList.add("page-loading");
};

// Static pages are ready after browser resources load; data pages signal readiness after their API work.
if (document.body.dataset.loadingMode === "static") {
  window.addEventListener("load", window.hidePageLoader, { once: true });
} else {
  window.addEventListener("page-data-ready", window.hidePageLoader, { once: true });
}

// Opens or closes the menu and keeps its accessible state in sync.
function setNavigationOpen(isOpen) {
  navigationToggle.setAttribute("aria-expanded", String(isOpen));
  navigationToggle.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
  mainNavigation.classList.toggle("is-open", isOpen);
}

// Toggles the dropdown when the menu button is activated.
navigationToggle.addEventListener("click", () => {
  setNavigationOpen(navigationToggle.getAttribute("aria-expanded") !== "true");
});

// Closes the dropdown after a visitor follows a navigation link.
mainNavigation.addEventListener("click", event => {
  if (event.target.closest("a")) setNavigationOpen(false);
});

// Lets keyboard users dismiss the dropdown with Escape.
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && navigationToggle.getAttribute("aria-expanded") === "true") {
    setNavigationOpen(false);
    navigationToggle.focus();
  }
});

// Restores the desktop navigation when the viewport grows beyond the mobile breakpoint.
window.matchMedia("(min-width: 701px)").addEventListener("change", event => {
  if (event.matches) setNavigationOpen(false);
});
