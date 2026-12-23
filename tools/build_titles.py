#!/usr/bin/env python3
"""Collect one-line package titles from OpenWrt source checkouts.

Usage: python3 tools/build_titles.py OUT.json CHECKOUT [CHECKOUT ...]
Checkouts: openwrt, packages, luci, routing (branch matching the release).
"""
import json
import pathlib
import re
import sys

DEFINE = re.compile(r"^define (Package|KernelPackage)/(\S+)\s*$")
TITLE = re.compile(r"^\s*TITLE\s*([:+]?)=\s*(.+?)\s*$")
CALL = re.compile(r"\$\(call (?:Package|KernelPackage)/([^,)\s]+)")
PKG_NAME = re.compile(r"^PKG_NAME\s*:?=\s*(\S+)", re.M)
LUCI_TITLE = re.compile(r"^LUCI_TITLE\s*:?=\s*(.+?)\s*$", re.M)
BUILD = re.compile(r"call (BuildPackage|KernelPackage),([^,)\s]+)")


def title_of(name, blocks, seen=()):
    """Title of a define block, following `$(call Package/x/Default)`."""
    block = blocks.get(name)
    if block is None or name in seen:
        return None
    inherited = None
    for parent in block["calls"]:
        inherited = title_of(parent, blocks, (*seen, name))
        if inherited:
            break
    if not block["title"]:
        return inherited
    if block["append"] and inherited:
        return f"{inherited} {block['title']}"
    return block["title"]


def scan(path, titles):
    text = path.read_text(errors="replace")
    luci = LUCI_TITLE.search(text)
    if luci:
        titles.setdefault(path.parent.name, luci.group(1))
        return
    name = PKG_NAME.search(text)
    pkg_name = name.group(1) if name else path.parent.name
    text = text.replace("$(PKG_NAME)", pkg_name)

    blocks, packages, current = {}, {}, None
    for line in text.splitlines():
        start = DEFINE.match(line)
        if start:
            kind, pkg = start.groups()
            current = blocks.setdefault(pkg, {"title": None, "append": False, "calls": []})
            if "/" not in pkg:
                packages[("kmod-" + pkg) if kind == "KernelPackage" else pkg] = pkg
        elif line.startswith("endef"):
            current = None
        elif current is not None:
            current["calls"] += CALL.findall(line)
            title = TITLE.match(line)
            if title:
                value = title.group(2).replace("$(TITLE)", "").strip()
                if value and "$" not in value:
                    current["title"] = value
                    current["append"] = title.group(1) == "+"

    for kind, pkg in BUILD.findall(text):
        packages.setdefault(("kmod-" + pkg) if kind == "KernelPackage" else pkg, pkg)

    for package, block in packages.items():
        title = title_of(block, blocks)
        if title and "$" not in package:
            titles.setdefault(package, title)


def main(out, roots):
    titles = {}
    for root in map(pathlib.Path, roots):
        for path in sorted(root.rglob("*")):
            if path.is_file() and (path.name == "Makefile" or path.suffix == ".mk"):
                scan(path, titles)
    pathlib.Path(out).write_text(
        json.dumps(titles, sort_keys=True, separators=(",", ":")) + "\n"
    )
    print(f"{len(titles)} package titles written to {out}")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
