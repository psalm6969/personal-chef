# Personal Chef

**Status: Work in progress / prototype.** Personal Chef is a Russian-language meal planner for Android and iOS. It builds menus around food preferences, portions, cooking time and available equipment, and keeps the resulting plans and shopping checklists on the device.

## Features

- Create a meal plan from bundled recipes in demo mode. Choose a planning period, replace dishes, and mark shopping items as bought.
- Save recipes and food preferences locally. Reopen saved plans and favorites offline.
- Optionally request recipes from a Node.js API with GigaChat or an OpenAI-compatible provider. The server can use a local recipe catalog when those data files are supplied.

## Screenshot

Expo web preview in a mobile viewport, using bundled demo recipes.

<img src="docs/screenshots/demo-menu.png" alt="Generated demo menu in Personal Chef" width="360">

## Architecture

The Expo app handles interaction, calendar logic and preferences. AsyncStorage persists client state. Demo mode uses bundled recipes and the same filtering rules used elsewhere in the application. AI mode sends selected preferences, constraints, recent meal names and user input to the configured API. Zod validates request and response shapes used by the backend.

```mermaid
flowchart LR
    UI[Expo and React Native screens] <--> Local[(AsyncStorage)]
    UI --> Planner[Meal planner]
    Planner --> Demo[Bundled recipes]
    Planner --> API[Node.js generation API]
    API --> Schema[Zod validation]
    API --> Catalog[Optional local recipe sources]
    API --> LLM[GigaChat or OpenAI-compatible provider]
```

## Project layout

- `App.js` wires screens, navigation and local state.
- `src/` contains the screens, date handling, planner logic and demo recipes.
- `server.mjs` exposes `/health` and `/generate`.
- `gigachat.mjs` handles GigaChat authentication and generation calls.
- `recipe-catalog.mjs` loads and filters optional datasets.
- `planner.test.mjs` contains the automated tests.

## Try the local demo

Install Node.js 22.13 or newer and use Expo Go compatible with SDK 58 or an Expo development build.

```sh
npm ci
npm start
```

Complete onboarding, then open **Профиль** (Profile) and enable **Включить деморежим** (Enable demo mode). Under **Меню** (Menu), select **Составить меню** (Build menu). For a first run, leave the default week and cooking preferences. Open a recipe or mark an ingredient on the shopping screen. The demo requires no API server or credentials.

For optional provider configuration, copy `.env.example` to `.env`, configure the server-side provider and run `npm run api`. The API binds to loopback by default. For a phone on your development LAN, configure the host binding and the matching public app URL. Environment variables prefixed with `EXPO_PUBLIC_` are included in the client bundle. Keep all credentials server-side. See the [Russian guide](README.ru.md) for setup details and source attribution.

## Verification

Run `npm run check` for the Node test suite and `npx expo export --platform all` to export the mobile bundles. For this portfolio update, a clean `npm ci` and the Android and iOS bundle exports completed. The web preview generated a seven-day plan with the bundled demo recipes. Automated tests and on-device checks were skipped. The dependency audit reported zero high or critical findings and three moderate findings in the Expo dependency chain.

## Limitations and roadmap

The demo has a small built-in recipe set. The optional catalog datasets are separate from the public checkout. The development API requires authentication, rate limiting and HTTPS before public deployment. Device behavior and live provider responses require independent verification. Planned features include pinned meals, planning from ingredients on hand and a consolidated shopping list across meals.
