# Pokédex Explorer

A responsive Pokémon encyclopedia built with **HTML, CSS, and vanilla JavaScript**, using data from the free [PokéAPI](https://pokeapi.co/).

There is no build step, no npm install, and no API key.

## Getting started

1. Extract the project.
2. Start a local web server from the project folder, for example:

   ```bash
   python -m http.server 8000
   ```

   VS Code Live Server or XAMPP also work.
3. Open <http://localhost:8000> in your browser.

An internet connection is required, because Pokémon data, images, fonts, and Bootstrap are loaded online.

## Features

### Browse
- **Pokémon list:** 24 per page, with search by name or number, a type filter, and sorting by number, name, or any of the six base stats.
- **By game:** find Pokémon by game version or region.
- **Locations:** explore cities, routes, caves, and other places by game version group.
- **Evolutions:** see which Pokémon evolve and into what.
- **Legendary & Mythical:** filter and search these special Pokémon.
- **Moves:** search, filter by type, damage class, and generation, and sort by power, accuracy, or PP.
- **Abilities:** search and filter by generation.
- **Items:** 24 per page, with search by name or number, filters for bag pocket, use, and what the item can do, and sorting.

### Detail pages
- **Pokémon:** types, weaknesses, color-coded base stats, abilities, moves, sprites, cries, game appearances, encounter locations, evolution requirements, species and breeding data, and the evolution family.
- **Moves:** power, accuracy, PP, effect, type effectiveness, TMs, contest data, past values, translated names, and in-game descriptions. Includes move search and previous/next buttons.
- **Items:** every field PokéAPI provides, including effects, prices, attributes, descriptions by game, translated names, and wild Pokémon that hold the item. Each has a Where to Find section listing the locations of wild Pokémon that carry it. Open one from the Items page or a Pokémon's evolution requirements.
- **Abilities:** effect descriptions, translated names, and every Pokémon that can have the ability.
- **Games and locations:** version, generation, region, area, and encounter information.

### Interface
- Works on phones, tablets, and desktops.
- Responsive header with grouped dropdown menus, and a hamburger menu on small screens.
- Loading screen while data is fetched.
- Rounded buttons and familiar Pokémon type colors.

## Base-stat colors

On each Pokémon page, the stat bars shade from red to green using one fixed scale:

| Stat value | Color |
| --- | --- |
| 30 or lower | Red |
| 75 | Yellow |
| 120 or higher | Green |

These cutoffs are design choices. They are not rankings calculated from all Pokémon.

## Pages

| File | Content |
| --- | --- |
| `index.html` | Pokémon list |
| `details.html?id=NAME_OR_NUMBER` | Pokémon details |
| `move-details.html?move=NAME` | Move details |
| `ability-details.html?ability=NAME` | Ability details |
| `item-details.html?item=NAME` | Item details |
| `games.html` | Pokémon by game or region |
| `game-details.html?version=NAME` | Game version details |
| `locations.html` | Location explorer |
| `location-details.html?id=ID` | Location details |
| `evolutions.html` | Evolutions |
| `items.html` | Item explorer |
| `moves.html` | Move explorer |
| `abilities.html` | Ability explorer |
| `legendary.html` | Legendary and Mythical Pokémon |
| `about.html` | About and game catalog |

## Project structure

```text
.
├── *.html              One file per page
├── site.webmanifest
├── LICENSE
├── README.md
└── assets/
    ├── css/styles.css  All styles
    ├── img/            Poké Ball icons
    └── js/
        ├── api-cache.js    Shared requests, retries, and caching
        ├── navigation.js   Header and footer links (SITE_LINKS), loading screen, back-to-top, social links
        ├── app.js          Pokémon list
        └── *.js            Page-specific scripts
```

## Data and caching

- **REST:** `https://pokeapi.co/api/v2/` supplies most detail data.
- **GraphQL:** `https://graphql.pokeapi.co/v1beta2` loads larger lists in fewer requests.
- Many responses, including those for the Pokémon, move, and ability pages, are saved in the browser for up to 24 hours. To force fresh data, clear the site's storage in your browser.

## Known limitations

- Location game filters work by generation and region, so they cannot reliably tell apart two games of the same generation.
- Some newer or unusual entries are missing descriptions or other fields in PokéAPI.

## Credits and license

- Data from [PokéAPI](https://pokeapi.co/); images from [PokeAPI/sprites](https://github.com/PokeAPI/sprites).
- Layout uses [Bootstrap 5.3.9](https://getbootstrap.com/) and the Nunito font.
- The code is released into the public domain under [The Unlicense](LICENSE).
- Pokémon names and artwork belong to their respective owners. This is a fan-made, educational project.

## Legal pages

`privacy.html`, `terms.html`, `cookies.html`, `disclaimer.html`, `copyright.html`, and `accessibility.html` are linked from every footer through `LEGAL_LINKS` in `assets/js/navigation.js`. Data is saved in the browser only after the visitor accepts it. Update these pages if you add analytics, forms, advertising, or another outside service. They are general drafts, not legal advice.
