# 121 Film Tests

Motion tests rendered as PNG frame sequences for the film edit.

- **Frame:** 2560 × 2560 (1:1)
- **Rate:** 30 fps
- **Output:** `renders/<test>/<date_time>_seed<n>/<test>_0001.png …`

## Run it

    npm install   (first time only)
    npm run dev

Open the address it prints, pick a test, and press **Render PNG sequence**.
Frames are saved one by one and do not depend on how fast your computer is.

## Add a test

Copy a file in `src/tests/`, rename it (the number at the front sets the order),
and change the `name`, `duration`, `create`, `update` and `draw` parts.
Set `background: 'transparent'` to render frames with an alpha channel.

## Sliders and saved looks

Tests that list `params` (Cell Section does) get a slider panel on the right.

- Plain sliders change the picture instantly, even while it plays.
- Sliders marked **●** change how the organism grows, so it regrows from the
  start up to the frame you're on (a fraction of a second).
- Double-click a slider's name to put it back to its default. Changed ones show in orange.
- **Save look…** stores the current sliders and seed under a name in
  `presets/<test>.json` (part of the project, so looks can be shared and kept).
- Every render saves a `settings.json` next to its frames, so any shot can be remade.
- If a render stops partway, **Resume render** carries on into the same folder.

## Hosting it online

The tool is also a website, hosted on Vercel and connected to the GitHub repo
https://github.com/charliejeffries/cell-structure. Push changes to GitHub and
Vercel rebuilds the site about a minute later.

Online there's no server to write files, so two things work a little differently:

- **Render** asks you to pick a folder on your computer, then writes the PNGs and
  `settings.json` straight into it (inside `<test>/<run>/`). This needs **Chrome or Edge**.
  Safari and Firefox can preview and use the sliders, but can't render.
- **Saved looks** are kept in that browser. Use **Export looks** to save them as a
  file and **Import looks** to load someone else's. Any looks in `presets/` when the
  site is built are included for everyone.

To try the website version on your Mac first: `npm run build`, then `npm run preview`
and open http://localhost:5181.
