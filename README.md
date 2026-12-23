# Flash-O-Matic

A beginner-friendly, **unofficial** web front end for building custom
[OpenWrt](https://openwrt.org) firmware. Pick your router, pick goals such as
"Everyday home" or "Travel router", read what each package does, and build.

It is a static site with no build step and no backend of its own:

- Device lists and default packages come from `downloads.openwrt.org`.
- Custom images are built by OpenWrt's Attended Sysupgrade server,
  `sysupgrade.openwrt.org`.

## Features

- Checks your added packages against the package lists for your router before
  queueing a build.
- Remembers a build in progress in your browser, so you can close the page and
  come back.
- Asks what your router runs now, then shows the matching file and install steps.

- Links to your router on the OpenWrt wiki, and lists setup steps for what you
  picked (`js/checklist.js`), which you can tick off or save.

- "Help me choose" quiz, a floating build bar, and a progress bar with an optional
  browser notification while the build is queued (`js/quiz.js`).

- Tap underlined jargon for a plain explanation (`js/glossary.js`).
- Share a setup as a link, with or without your router.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Publish with GitHub Pages

Repository **Settings → Pages → Build and deployment → Deploy from a branch**,
choose `main` and `/ (root)`. GitHub Pages on a free plan needs a public repository.

## Edit the explanations

Curated packages, presets and categories are in `js/catalog.js`.

## Refresh the package search

`data/titles.json` holds one-line titles taken from the OpenWrt 25.12 sources.

```sh
for r in openwrt packages luci routing; do
  git clone --depth 1 -b openwrt-25.12 https://github.com/openwrt/$r /tmp/owrt/$r
done
python3 tools/build_titles.py data/titles.json /tmp/owrt/{openwrt,packages,luci,routing}
```

## Test

```sh
npm test                # logic and catalog, no dependencies
node tests/browser.mjs  # the whole page; needs Playwright with Chromium
node tools/check_packages.mjs  # curated packages against the live release
```

GitHub Actions runs the first two on every push, and the package check weekly.
Checks do not stop GitHub Pages from publishing; watch for failure emails.
Dashboard menu names in `js/checklist.js` are not checked automatically.

## Limits

- Descriptions are written for OpenWrt 25.12. Some package names differ in 24.10;
  the build server reports a name it cannot find.
- The package search lists all packages; availability is checked once you add one.
- Flashing firmware can permanently break a router. Check your device's OpenWrt
  wiki page first.

## License

The code is under the [MIT License](LICENSE). The package titles in
`data/titles.json` are taken from OpenWrt's source repositories and keep their
own licenses.
