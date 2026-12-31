# Developer portfolio template

A static site. All text, projects, images, resume and the two accent colours are edited in forms.

## Artwork

Replace the portraits in `src/art/` (`portrait.jpg`, `about.jpg`) with your own before you publish, or add a photo in the content editor to use it on the front. They are here to show the layout and are not free to reuse. Icons are by Lorc and Delapouite from [game-icons.net](https://game-icons.net), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/); keep the footer credit if you keep them.

## Put it online (once)

1. **GitHub.** Click **Use this template**, then **Create a new repository**, to get your own copy.
2. **Netlify.** At https://app.netlify.com choose "Add new project", then "Import an existing project", and pick the repository. The settings are read from `netlify.toml`.
3. **Contact form.** Create a free account at https://resend.com, make an API key, and add the variables from `.env.example` in Netlify. The `onboarding@resend.dev` sender only delivers to your own Resend account email; verify a domain to use your own sender. Redeploy afterwards.
4. **Editor.** Sign in at https://app.pagescms.org with GitHub and open the repository.

## Update it (any time)

Open the editor, change **Profile** or **Projects**, save. Saving commits to GitHub and Netlify rebuilds.
Delete the "Sample:" projects and set **Featured project** to the exact title of one of yours.

## Optional spam check

The form already has a hidden trap field and a limit of 5 messages a minute per visitor. To add Cloudflare Turnstile,
put the site key in the editor (Profile) and `TURNSTILE_SECRET_KEY` in Netlify.

## Analytics and monitoring

The site records clicks on resume, GitHub, LinkedIn and project links, browser errors, and LCP, CLS and INP.
No cookies, IP addresses or user agents are stored.

- Read events in Netlify under Logs, Functions, `collect`. Netlify keeps logs for a limited time, so this is not a dashboard.
- Once a day `p95-alert` checks the previous day's LCP and emails `CONTACT_TO` if p95 is over 2.5s (needs at least 20 visits).

## If something breaks

- A failed build is not published. Netlify keeps the last good version live.
- A build that succeeds but looks wrong: in Netlify, Deploys, open an older one and choose "Publish deploy".

## On your computer (optional)

    npm install
    npm run build
    npm run preview     # http://localhost:4173
    npm run test:site   # browser tests (first run: npx playwright install chromium)

Fonts are Inter, under the SIL Open Font License (`src/fonts/LICENSE.txt`).
