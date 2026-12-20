# Framefinder — Image Search Engine

Framefinder is a responsive, browser-only photo search app built with plain HTML, CSS, and JavaScript. It uses the Unsplash REST API to search photos and display popular images, with results linked directly to Unsplash.

## Features

- Search Unsplash photos, filter by orientation, and load additional pages.
- Responsive masonry-style photo gallery, lazy-loaded images, and skeleton placeholders.
- Photographer attribution on photo cards and in the full-screen lightbox.
- Lightbox navigation, keyboard controls, image details, copy-link, and download actions.
- Save favourites and recent searches in browser local storage.
- Optional infinite scrolling (off by default), light/dark theme, and request quota display.
- Search results are cached in memory to avoid repeating API requests.

## Get an Unsplash Access Key

1. Create or sign in to an account at [Unsplash](https://unsplash.com/).
2. Register an application in the [Unsplash Developers](https://unsplash.com/developers) dashboard.
3. Copy the application's **Access Key** (not its Secret Key).
4. Open `config.js` and replace the existing string value with your key, keeping the quotes:

   ```js
   const UNSPLASH_ACCESS_KEY = "YOUR_ACCESS_KEY";
   ```

You can also paste a key into the setup banner in the app. That key is saved in this browser's local storage and takes precedence over `config.js`.

> Browser apps cannot keep an Access Key secret: it is visible to anyone using the page. Use an Unsplash key intended for this client-side demo, follow Unsplash's API guidelines, and monitor its rate limits.

## Run locally

Open the project folder in VS Code and start it with the **Live Server** extension. Open `index.html` using **Open with Live Server**. A local web server is recommended instead of opening the file directly so browser requests and URL behavior work consistently.

The app requests popular photos on first load. Search with at least three characters, press Enter or click **Search**, or choose a suggestion chip. Your browser needs internet access to load Unsplash images and call its API.

## Project files

- `index.html` — semantic page structure and accessible controls.
- `style.css` — responsive layout, gallery, themes, and lightbox styles.
- `script.js` — Unsplash requests, caching, rendering, search, favourites, and interactions.
- `config.js` — client-side Unsplash Access Key.
