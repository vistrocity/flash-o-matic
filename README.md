# Flash-O-Matic

A beginner-friendly, **unofficial** web front end for building custom
[OpenWrt](https://openwrt.org) firmware. Pick your router, pick goals such as
"Everyday home" or "Travel router", read what each package does, and build.

It is a static site with no build step and no backend of its own:

- Device lists and default packages come from `downloads.openwrt.org`.
- Custom images are built by OpenWrt's Attended Sysupgrade server,
  `sysupgrade.openwrt.org`.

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
npm test
```

## Limits

- Descriptions are written for OpenWrt 25.12. Some package names differ in 24.10;
  the build server reports a name it cannot find.
- The package search does not check availability for your router.
- Flashing firmware can permanently break a router. Check your device's OpenWrt
  wiki page first.
