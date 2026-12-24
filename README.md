# Pokédex Explorer

A responsive Pokémon browser built with **HTML, CSS, and vanilla JavaScript**, powered by the free [PokéAPI](https://pokeapi.co/).

## Features

- Home page with Pokémon cards, official artwork, Pokédex numbers, and types.
- Search by Pokémon name or Pokédex number.
- Filter by Pokémon type using the API's type endpoint.
- Sort by number or name.
- Pagination (24 Pokémon per page).
- Shareable listing URLs preserve pagination and active search/filter settings.
- Individual detail page for every Pokémon.
- Game appearance page for finding Pokémon recorded in a selected game version.
- Locations explorer for discovering cities, routes, caves, and other places across game version groups.
- Filter locations by game version group, with region and area information plus a searchable location list.
- Evolutions page listing Pokémon that can evolve, including their next forms.
- Legendary & Mythical page with live species classification, category filtering, and search.
- About page with the complete, live PokéAPI game-version catalog.
- Responsive sticky navigation with a mobile dropdown menu.
- Poké Ball browser icons, mobile home-screen icon, and web app manifest.
- A Poké Ball loading screen shown until each page's initial content is ready.
- Detail data includes types, base stats, abilities, moves, forms, sprites, cries, game appearances, held items, species data, breeding information, and evolution family.
- Responsive layout powered by Bootstrap 5.3.9 grid utilities and custom CSS.
- Monochrome black-and-white palette across listing and detail pages.
- High-contrast hero with Pokémon artwork above the listing.
- Large Pokémon image-gallery footer with useful resource links.
- API responses are cached in memory on the home page to avoid repeat requests.
- Source code is formatted with consistent indentation and explanatory comments for the code statements and logical sections.
- Every Pokémon card has a dedicated **View details** button; the artwork itself is not a navigation link.
- Pokémon detail links remember the originating listing page and return visitors to its results section.

## Project structure

```text
pokedex-js/
├── index.html
├── details.html
├── move-details.html
├── games.html
├── locations.html
├── evolutions.html
├── legendary.html
├── about.html
├── site.webmanifest
├── assets/
│   ├── css/
│   │   └── styles.css
│   ├── img/
│   │   ├── pokeball.svg
│   │   ├── pokeball-32.png
│   │   ├── pokeball-192.png
│   │   ├── pokeball-512.png
│   │   └── apple-touch-icon.png
│   └── js/
│       ├── app.js
│       ├── about-games.js
│       ├── details.js
│       ├── evolutions.js
│       ├── games.js
│       ├── locations.js
│       ├── move-details.js
│       ├── legendary.js
│       └── navigation.js
└── README.md
```

## Run the project

1. Extract the ZIP file.
2. Open the project folder in Visual Studio Code.
3. Start a local server (recommended: VS Code Live Server, XAMPP, or another static HTTP server).
4. Open `index.html` through the local server.

You can also open `index.html` directly in a modern browser, but a local server is recommended.

## Styling and responsive layout

- Bootstrap 5.3.9 is loaded from the official jsDelivr CDN; no npm installation is required.
- Custom CSS applies the black-and-white visual theme.
- Hero and footer artwork are loaded from the public PokeAPI sprites GitHub repository.

## API endpoints used

| Endpoint | Purpose |
| --- | --- |
| `GET /pokemon?limit=2000&offset=0` | Loads the Pokémon name index. |
| `GET /pokemon/{id-or-name}` | Loads Pokémon details. |
| `GET /move/{id-or-name}` | Loads a move's stats, effect, history, and translated names. |
| `GET /move?limit=2000` | Loads move names for search and previous/next links. |
| `GET /machine/{id}` | Finds the TM, HM, or TR for a move in each game. |
| `GET /contest-effect/{id}`, `GET /super-contest-effect/{id}` | Loads contest performance. |
| `GET /type/{type}` | Also shows a move type's effectiveness. |
| `GET /type` | Loads available Pokémon types. |
| `GET /type/{type}` | Gets Pokémon belonging to a selected type. |
| `GET /version` | Loads available Pokémon game versions. |
| `GET /version?limit=1000&offset=0` | Lists all game versions shown on the About page. |
| `GET /version-group?limit=1000&offset=0` | Loads game version groups for the locations filter. |
| `GET /version-group/{id}` | Reads the generation and regions associated with a game group. |
| `GET /region/{id}` | Loads the locations belonging to each selected region. |
| `GET /location/{id}` | Loads location details, generation game indices, and areas. |
| `GET /pokemon/{id-or-name}` | Reads version-specific game appearance indices. |
| `GET /pokemon-species/{id-or-name}` | Loads species details, breeding data, and Legendary/Mythical classifications. |
| `GET /evolution-chain/{id}` | Loads the Pokémon evolution family. |
| `GET /evolution-chain` | Lists available evolution chains for the evolutions page. |
| `GET /pokemon-species?limit=2000&offset=0` | Loads species names for the Legendary & Mythical page. |

Base URL: `https://pokeapi.co/api/v2/`

## Notes

- PokéAPI is a public, community-maintained REST API. This project only sends GET requests.
- Search is performed locally against the complete Pokémon name index retrieved from the API.
- The moves panel shows 60 moves at first, with a button to show the rest. Each links to `move-details.html?move=NAME`.
- The Pokémon, move, and ability detail pages save API responses in the browser for up to a day. The full move list count is also shown.
- Pokémon height is converted from decimetres to metres, and weight from hectograms to kilograms.
- Some species fields are optional and may be unavailable for certain Pokémon.
- Pokémon names and artwork are trademarks and/or property of their respective owners. This project is an educational, non-commercial API client.


## Latest visual refinements

- Black header and navigation with white branding and links.
- Phone screens display one full-width Pokémon card per row.
- Tablet screens display two cards per row, standard desktop screens display three, and wide desktop screens display four.
- Desktop cards use larger artwork, more internal spacing, and a more spacious grid than the mobile layout.
- Details are opened with a dedicated, keyboard-accessible button on each card.
- Pokémon artwork remains in its original full color; the monochrome palette applies to the interface.
- Type badges use familiar Pokémon game type colors.


## Pokémon listing layout

The Pokémon listing uses a dedicated CSS Grid rather than mixing Bootstrap row/column sizing with custom card widths. This prevents cards from unexpectedly taking the full row.

- Desktop (1200px and wider): four Pokémon per row.
- Laptop / standard tablet landscape (768px–1199px): three Pokémon per row.
- Small tablet (576px–767px): two Pokémon per row.
- Phone (575px and narrower): one full-width Pokémon per row.

The cards retain the original compact listing appearance, and each card keeps its separate **View details** button.


## Base-stat sorting

The sorting dropdown now includes both highest-to-lowest and lowest-to-highest rankings for all six base stats: HP, Attack, Defense, Special Attack, Special Defense, and Speed. The first time a base-stat ranking is selected, the app loads the required Pokémon records with a limited number of concurrent requests and displays progress. The records are cached, so later stat sorts do not repeat those API requests. Search and type filtering continue to work together with the selected stat ranking.


## Locations explorer

The `locations.html` page uses PokéAPI's Locations group. Select a game version group to see the locations associated with its generation and regions. Search can match a location name, area name, or region name. Each location card displays its region, available areas, and a link to the corresponding PokéAPI record.

**Important API detail:** PokéAPI's `Location.game_indices` identify generations, not individual game editions. The game filter therefore selects a version group and matches its generation, while limiting the results to the regions listed by that version group. It cannot reliably distinguish two editions within the same generation (for example, Ruby from Sapphire) because the location resource does not expose edition-specific game indices.

The page caches region and location responses in memory and limits concurrent requests to avoid sending a large burst of requests to the API.


### Location details

The Locations explorer now links to a dedicated detail page (`location-details.html?id=LOCATION_ID`). It displays location and region metadata, generation indices, areas, encounter method rates, Pokémon encounters, version-specific encounter chances, and direct PokéAPI record links. A shared full-screen Poké Ball loader is shown while a selected game's locations are being retrieved.
