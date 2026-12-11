# Remotion Render Dashboard

A small Arabic-language web dashboard that accepts a Remotion project ZIP, starts a GitHub Actions render, tracks its status, and downloads the finished video artifact.

## What it supports

- Upload a ZIP file of a **Remotion project** (maximum 40 MB).
- Upload the ZIP in 2 MB parts so Vercel's request-size limit does not reject the complete project.
- Render the composition whose exact `id` is supplied with the entry-point path (defaults: `src/index.ts` and `Composition`).
- Allow up to 240 minutes per GitHub Actions render.
- Install optional Python dependencies from `requirements.txt`.
- Run `scripts/pre_render.py` automatically when present, to generate or prepare audio and assets before Remotion starts.
- Provide FFmpeg and Liberation fonts on the runner.
- Download the rendered `video.mp4` as a ZIP artifact from the dashboard.
- Track multiple independent render jobs in the browser, including simultaneous runs.
- Show per-step GitHub Actions status and readable error log excerpts for failed jobs.
- Keep job history in the current browser's local storage; the Vercel environment variables do not change.

It does not convert arbitrary files or arbitrary video-editing projects. The ZIP must contain a Node.js `package.json`, a working Remotion setup, and its dependencies. Rendering user-provided code executes that code in a GitHub-hosted runner; only upload projects you trust, and do not include credentials in them.

## GitHub configuration

1. Enable GitHub Actions for this repository.
2. Create a fine-grained personal access token limited to this repository with **Contents: read and write**, **Actions: read and write**, and **Metadata: read** permissions. Keep it only in the web host's server-side environment; never put it in browser code or commit it.
3. Configure the web app with:

   ```env
   GITHUB_OWNER=abdallh10055
   GITHUB_REPO=video-making-
   GITHUB_TOKEN=<fine-grained-token>
   APP_PASSWORD=<long-random-password>
   ```

4. Deploy this Next.js app to a Node.js host that supports server routes and request bodies up to at least 41 MB. GitHub Pages alone cannot run these authenticated server endpoints. For local use, copy `.env.example` to `.env.local`, fill in the values, then run `npm install && npm run dev`.
5. Open the deployed site and sign in with `APP_PASSWORD`. Upload a ZIP with its Remotion entry file path and the exact `id` passed to `<Composition>`. For example, the ZIP's top level may contain `package.json` and `src/index.ts`, while the composition ID is `Composition`.

The workflow is `.github/workflows/render.yml`. It renders on GitHub Actions and stores the MP4 as an artifact for seven days. The dashboard streams the artifact ZIP to the browser; extract it to get `video.mp4`.

The browser sends each 2 MB source part in a separate request. The server stores each part in that render's temporary Git branch, and GitHub Actions assembles the ZIP before extraction. No additional Vercel environment variables or storage service are needed.

The dashboard refreshes active jobs every 20 seconds. Its stage indicator counts completed GitHub Actions steps; it is not a frame-accurate percentage for the video render. Failed runs show the failed step and matching log excerpts, with a link to the complete GitHub Actions log.

For Python-generated media, place a `requirements.txt` and `scripts/pre_render.py` in the ZIP root. The script should write generated audio or images into `public/`, or another path referenced by the Remotion entry point. Each render uses a clean runner, so dependencies and generated files are rebuilt for every upload.

## Operational notes

- The API stores each uploaded source archive in 2 MB parts on a dedicated `render/<job-id>` branch in this repository. These branches and parts are retained; remove them periodically if you need to reclaim repository storage.
- GitHub Actions usage and artifact storage are subject to the repository's plan and quota.
- The app uses a shared password rather than per-user accounts. Use HTTPS and a strong password, and restrict access to the deployed URL if it will be shared.
- Upload limits on serverless hosts may be lower than this app's 40 MB limit. Choose a host whose request-body limit supports the configured maximum.
