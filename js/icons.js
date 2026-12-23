// Small line icons, drawn on a 24x24 grid.
const PATHS = {
  web: "M3 5h18v14H3z M3 9h18 M6 7h.01 M9 7h.01",
  speed: "M4 18a8 8 0 1 1 16 0 M12 18l4-6",
  block: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z M9 12l2 2 4-4",
  vpn: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3 M12 14v3",
  wifi: "M3 9a14 14 0 0 1 18 0 M6 13a9 9 0 0 1 12 0 M9.5 16.5a4 4 0 0 1 5 0 M12 20h.01",
  usb: "M12 3v15 M9 6l3-3 3 3 M12 14l-5-3V8 M12 16l5-3v-3 M10.5 19.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  internet: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18",
  monitor: "M4 20V10 M10 20V4 M16 20v-7 M22 20H2",
  tools: "M4 6l6 6-6 6 M12 19h8",
  home: "M3 11l9-8 9 8 M5 10v10h14V10 M10 20v-6h4v6",
  privacy: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  remote: "M8 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M12 12h10 M18 12v4 M22 12v3",
  travel: "M5 8h14v12H5z M9 8V5h6v3 M9 12v4 M15 12v4",
  nas: "M4 4h16v7H4z M4 13h16v7H4z M8 7.5h.01 M8 16.5h.01",
};

export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", PATHS[name] || PATHS.web);
  svg.append(path);
  return svg;
}
