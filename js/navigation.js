// Controls the compact navigation dropdown used on phone-sized screens.
const navigationToggle = document.querySelector(".nav-toggle");
const mainNavigation = document.getElementById("mainNavigation");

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
