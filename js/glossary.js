// One-line, plain-word explanations for jargon. Longest terms are matched first.
export const TERMS = {
  "sysupgrade": "A firmware file for a router that already runs OpenWrt.",
  "factory": "A firmware file for installing OpenWrt over the maker's original software.",
  "firmware": "The software that runs the router itself.",
  "WireGuard": "A modern, fast kind of VPN.",
  "VPN": "An encrypted tunnel between your devices and another network.",
  "mesh": "Several routers working together as one Wi-Fi network.",
  "DNSSEC": "A check that name lookup answers have not been tampered with.",
  "DNS": "The internet's phone book: it turns website names into addresses.",
  "SQM": "Smart queue management: stops one big download from delaying everything else.",
  "SSH": "A secure way to type commands on the router from your computer.",
  "IP address": "The number that identifies a device or your home on a network.",
  "NAT": "How your router shares one internet address among all your devices.",
  "roaming": "Your phone moving between access points as you walk around.",
  "tethering": "Sharing a phone's internet connection with another device.",
  "APN": "A setting from your mobile carrier that a modem needs to connect.",
  "packages": "Add-on pieces of software for the router.",
  "package": "An add-on piece of software for the router.",
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERN = new RegExp(
  `(?<![\\w-])(${Object.keys(TERMS).sort((a, b) => b.length - a.length).map(escape).join("|")})(?![\\w-])`, "gi");

export const definition = (word) =>
  TERMS[Object.keys(TERMS).find((t) => t.toLowerCase() === word.toLowerCase())];

/** Split text into plain strings and `{ term }` parts, marking each term once. */
export function splitTerms(text) {
  const parts = [];
  const seen = new Set();
  let end = 0;
  for (const match of text.matchAll(PATTERN)) {
    const word = match[0];
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(text.slice(end, match.index), { term: word });
    end = match.index + word.length;
  }
  parts.push(text.slice(end));
  return parts.filter(Boolean);
}
