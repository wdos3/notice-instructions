# UniVis

UniVis helps international students read photographed campus notices and decide what to do next. It was built around Korean bulletin boards. [Try UniVis](https://notice-instructions.vercel.app/).

## How it works

1. Upload or take up to three board photos. A photo can contain up to twelve notices.
2. Tap a numbered outline to see a poster's overview. The app shows priority, dates, locations, and source checks where available. Copies of the same notice can share a number within a photo.
3. Open **View details** for eligibility, benefits, deadlines, application steps, and document checklists. **Save instructions** keeps the result and its source image in this browser.

Priority uses optional preferences. In **Settings → Your priorities**, save named presets to switch between sets of preferences in this browser. Select a preset to load it, rename it, remove it, or overwrite it with your current preferences. Check the source before relying on a deadline or eligibility requirement, especially when the app flags uncertain text. The demo notices use sample data and work without an API key.

## Run locally

Use Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev
```

Open [localhost:5178](http://localhost:5178). Vite proxies API requests to the Express server at `127.0.0.1:3018`.

For photo analysis, copy [`.env.example`](.env.example) to `.env` and set `OPENAI_API_KEY` and `OPENAI_MODEL`. Choose a model that your OpenAI project can use with image input and Structured Outputs. Restart the dev server after editing environment variables.

`OPENAI_OVERVIEW_MODEL` optionally sets a separate model for box detection and short overviews. `OPENAI_MODEL` is used for detailed readings. The example environment file lists optional reasoning, request, and budget settings. Keep provider credentials in the server environment.

## Data and privacy

- Live analysis sends prepared images to OpenAI. API requests use `store: false`. Provider retention follows the account's [API data controls](https://developers.openai.com/api/docs/guides/your-data).
- When shared storage is configured, UniVis reuses poster boxes and overview readings for identical prepared images for up to seven days. The shared cache stores coordinates and extracted readings. It does not store photos or profiles.
- The browser groups likely copies using local OCR and source text. OCR text stays in the browser. Different photos are read independently.
- Current uploads are kept for the session. Explicitly saved notices and their images stay in IndexedDB. Preferences stay in local storage. Backup exports include the saved notice data and images.
- **Interpret text** sends the profile note to OpenAI when explicitly requested. Image requests do not include the user's preferences.

## Development

```sh
npm test
npm run lint
npm run format:check
npm run build
npx playwright install chromium
npm run test:e2e
```

Build before running the Playwright suite. The suite uses local desktop and mobile Chromium profiles and synthetic or intercepted results. It does not require paid model calls. Run `npm start` after a build to serve the compiled app locally.

| Path                                                                                                                                                                                         | Purpose                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [`src/`](src/)                                                                                                                                                                               | React interface, photo preparation, local OCR, and saved notices |
| [`shared/`](shared/)                                                                                                                                                                         | Schemas, sample notices, and grouping and relevance rules        |
| [`server/`](server/) and [`api/`](api/)                                                                                                                                                      | Image validation, model requests, request limits, and API routes |
| [`tests/`](tests/)                                                                                                                                                                           | Browser tests and fixtures                                       |
| [`Instruction.md`](Instruction.md), [`PosterInstruction.md`](PosterInstruction.md), [`OverviewInstruction.md`](OverviewInstruction.md), and [`ProfileInstruction.md`](ProfileInstruction.md) | Prompts used by the application                                  |

Run `npm run check:instructions` after editing prompts. The [evaluation protocol](RESEARCH_EVALUATION.md) describes how to check source accuracy and measure student tasks.

The [Luna benchmark configuration](scripts/luna-benchmark.example.json) is an example for local model comparisons. Copy it, choose your own photo paths, and start with `npm run benchmark:luna -- path/to/config.json --dry-run`. Real benchmark runs can incur API charges. Evaluation outputs stay in ignored `.evaluation/` directories.

## Deploy

The [Vercel configuration](vercel.json) builds the Vite app to `dist` and serves the Express API through a Node function. Configure the server environment variables separately for Production and Preview. Use distinct credentials and limit namespaces when both environments accept uploads. Shared limits require Redis credentials and can be enforced with `SHARED_LIMITS_REQUIRED=true`.

After a deployment, check the site, `/api/health`, and the built-in demos. Verify live analysis separately with a photo you have permission to use.

## License

The bundled PaddleOCR models have an [accompanying license](public/assets/paddle-ocr-v1/LICENSE.txt). The repository currently has no project-wide license.
