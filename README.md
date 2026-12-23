<p align="center">
  <a href="https://vistrocity.github.io/flash-o-matic/"><img src="og.png" alt="Flash-O-Matic: build OpenWrt firmware in plain language" width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/vistrocity/flash-o-matic/actions/workflows/test.yml"><img src="https://github.com/vistrocity/flash-o-matic/actions/workflows/test.yml/badge.svg" alt="Test status"></a>
  <a href="https://github.com/vistrocity/flash-o-matic/actions/workflows/packages.yml"><img src="https://github.com/vistrocity/flash-o-matic/actions/workflows/packages.yml/badge.svg" alt="Package check status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License"></a>
</p>

<h3 align="center"><a href="https://vistrocity.github.io/flash-o-matic/">▶ Open Flash-O-Matic</a></h3>
<p align="center"><sub>Ctrl+click (⌘+click on a Mac) to open it in a new tab.</sub></p>

## About

OpenWrt can give a router features its maker never offered, such as ad blocking
for the whole home, a VPN, or smoother video calls. Choosing what to install is
the hard part: the package names mean little to a newcomer.

Flash-O-Matic explains each choice in everyday language, suggests packages from
a few simple questions, and builds the firmware using OpenWrt's own build
server. It is meant for people trying OpenWrt for the first time, and for anyone
who wants a quicker way to put together a build.

A friendly, **unofficial** front end for building custom
[OpenWrt](https://openwrt.org) router firmware.

> [!WARNING]
> Flashing firmware can permanently break a router. Read your router's OpenWrt
> wiki page, including how to recover it, before you start.

## How it works

| 1. Find your router | 2. Choose features | 3. Build | 4. Set up |
| --- | --- | --- | --- |
| Search by model and hardware revision | Take the quiz, pick a goal or browse topics | Queue the build and download the right file | Follow a checklist made for your choices |

## Screenshots

<table>
  <tr>
    <td width="66%" valign="top"><img src="docs/screenshots/features.png" alt="Goal cards and package explanations"></td>
    <td width="34%" valign="top"><img src="docs/screenshots/phone.png" alt="The page on a phone"></td>
  </tr>
</table>

<details>
<summary><b>The quiz and the after-flash checklist</b></summary>
<br>
<img src="docs/screenshots/quiz.png" alt="The Help me choose quiz" width="70%">
<br><br>
<img src="docs/screenshots/checklist.png" alt="The after-flashing checklist" width="70%">
</details>

## Features

**Choosing**
- A short "Help me choose" quiz that says why it suggests each package
- Goal cards such as Everyday home, Privacy and Travel router
- Plain-language "what it does" and "pick it if" for common packages
- Search across thousands of other packages
- Tap underlined jargon for a one-line explanation

**Building**
- Checks your packages exist for your router before queueing
- Queue progress, with an optional browser notification
- Resumes a build if you close or reload the page

**Installing**
- Shows the file that suits what your router runs now, with install steps
- A link to your router on the OpenWrt wiki
- A setup checklist you can tick off or save

**Sharing**
- Send a setup as a link, with or without your router

## Where the data goes

There is no backend of our own and no tracking code. Your browser talks
directly to:

| Server | Used for |
| --- | --- |
| `downloads.openwrt.org` | Router list, default packages, package lists |
| `sysupgrade.openwrt.org` | Building your image (it receives your router model and package list) |

GitHub Pages hosts the page itself. Preferences and your last build are kept in
your browser.

## Run it yourself

No build step:

```sh
git clone https://github.com/vistrocity/flash-o-matic
cd flash-o-matic
python3 -m http.server 8000   # then open http://localhost:8000
```

To publish a fork: **Settings → Pages → Deploy from a branch**, then `main` and
`/ (root)`. Update the repository links in `index.html`, `js/logic.js` and this
file.

## Contributing

Reports from real routers are the most useful help. Use
[New issue](https://github.com/vistrocity/flash-o-matic/issues/new/choose) and
pick **Flashing result**. See the [test plan](docs/testing.md).

| To change | Edit |
| --- | --- |
| Packages, explanations, goals | `js/catalog.js` |
| Quiz questions | `js/quiz.js` |
| Setup checklist | `js/checklist.js` |
| Jargon definitions | `js/glossary.js` |
| Look and layout | `style.css`, `index.html` |

<details>
<summary><b>Tests and maintenance</b></summary>

```sh
npm test                       # logic and catalog, no dependencies
node tests/browser.mjs         # the whole page; needs Playwright with Chromium
node tools/check_packages.mjs  # curated packages against the live release
```

GitHub Actions runs the first two on every push, and the package check weekly.
A failed check does not stop GitHub Pages from publishing. Dashboard menu names
in `js/checklist.js` are not checked automatically.

`data/titles.json` holds package titles from the OpenWrt 25.12 sources. To
refresh it:

```sh
for r in openwrt packages luci routing; do
  git clone --depth 1 -b openwrt-25.12 https://github.com/openwrt/$r /tmp/owrt/$r
done
python3 tools/build_titles.py data/titles.json /tmp/owrt/{openwrt,packages,luci,routing}
```

</details>

## Limits

- Explanations are written for OpenWrt 25.12. Some package names differ in 24.10.
- The package search lists all packages; availability is checked once you add one.
- Install steps are general. Some routers need a different method.

## License

The code is under the [MIT License](LICENSE). The package titles in
`data/titles.json` come from OpenWrt's source repositories and keep their own
licenses. Not affiliated with or endorsed by the OpenWrt project.
