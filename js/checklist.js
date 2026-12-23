// Setup steps to follow after flashing. Menu names match the OpenWrt 25.12 dashboard.
// `needs` lists the packages a step belongs to; steps without it always show.
export const STEPS = [
  { id: "password", title: "Set a router password", how: "System → Administration. Do this first." },
  { id: "wifi", title: "Set up Wi-Fi", how: "Network → Wireless. Edit each radio, set a name, choose WPA2 or WPA3 and a password, then enable it. A fresh install has Wi-Fi switched off." },
  { id: "time", title: "Set your time zone", how: "System → System." },

  { id: "sqm", needs: ["luci-app-sqm"], title: "Set your line speed for SQM", how: "Run a speed test first. In Network → SQM QoS, pick your internet (WAN) interface, enter about 90% of the measured download and upload speeds in kbit/s, and enable it." },
  { id: "adblock-fast", needs: ["luci-app-adblock-fast"], title: "Turn on ad blocking", how: "Services → AdBlock Fast. Enable and start the service." },
  { id: "adblock", needs: ["luci-app-adblock"], title: "Turn on ad blocking", how: "Services → Adblock. Enable it and choose your block lists." },
  { id: "banip", needs: ["luci-app-banip"], title: "Turn on banIP", how: "Services → banIP. Enable it and choose which lists to block. Take care not to block yourself." },
  { id: "doh", needs: ["luci-app-https-dns-proxy"], title: "Check encrypted DNS", how: "Services → HTTPS DNS Proxy. Pick a provider and make sure the service is running." },

  { id: "wireguard", needs: ["luci-proto-wireguard"], title: "Set up WireGuard", how: "Network → Interfaces → Add new interface, protocol WireGuard VPN. To connect home from outside, generate keys, add a peer for each device, and allow the port in Network → Firewall. For a VPN provider, enter the settings from their configuration file." },
  { id: "openvpn", needs: ["luci-app-openvpn"], title: "Load your OpenVPN profile", how: "VPN → OpenVPN. Upload the .ovpn file from your provider and start it." },
  { id: "tailscale", needs: ["tailscale"], title: "Sign in to Tailscale", how: "Connect to the router over SSH, run “tailscale up”, and open the link it prints." },
  { id: "pbr", needs: ["luci-app-pbr"], title: "Choose what uses the VPN", how: "Set up the VPN first, then add rules in Services → Policy Routing." },
  { id: "ddns", needs: ["luci-app-ddns"], title: "Set up Dynamic DNS", how: "Services → Dynamic DNS. Enter your provider, domain and login." },
  { id: "upnp", needs: ["luci-app-upnp"], title: "Enable UPnP", how: "Services → UPnP IGD & PCP. It lets devices open ports themselves, so enable it only if you need it." },
  { id: "acme", needs: ["luci-app-acme"], title: "Request a certificate", how: "Services → ACME certificates. You need a domain name pointing at the router." },

  { id: "usteer", needs: ["luci-app-usteer"], title: "Match your access points", how: "Give every access point the same Wi-Fi name and password, then check Network → Usteer." },
  { id: "mesh", needs: ["kmod-batman-adv"], title: "Build the mesh", how: "Set up a mesh (802.11s) Wi-Fi link in Network → Wireless and a batman-adv interface in Network → Interfaces on every router. The OpenWrt wiki has a full guide." },
  { id: "travelmate", needs: ["luci-app-travelmate"], title: "Connect Travelmate", how: "Services → Travelmate. Scan for a network and add it as an uplink." },
  { id: "relay", needs: ["luci-proto-relay"], title: "Set up the extender", how: "Join the main Wi-Fi from Network → Wireless (Scan), then add a Relay bridge in Network → Interfaces." },

  { id: "mount", needs: ["block-mount"], title: "Mount your USB drive", how: "Plug it in, open System → Mount Points, and enable a mount for it." },
  { id: "ksmbd", needs: ["luci-app-ksmbd", "luci-app-samba4"], title: "Share a folder", how: "Services → Network Shares. Add the folder on your drive and decide who may access it." },
  { id: "dlna", needs: ["luci-app-minidlna"], title: "Point the media server at your files", how: "Services → miniDLNA. Choose your media folder and enable it." },
  { id: "printer", needs: ["luci-app-p910nd"], title: "Share your printer", how: "Plug it in, enable it in Services → p910nd - Printer server, then add a network printer on your computer." },

  { id: "tether", needs: ["kmod-usb-net-rndis", "kmod-usb-net-ipheth"], title: "Use your phone's internet", how: "Turn on tethering on the phone. In Network → Interfaces, add a DHCP client on the new USB network device and put it in the wan firewall zone." },
  { id: "modem", needs: ["luci-proto-modemmanager", "luci-proto-qmi"], title: "Set up the mobile modem", how: "Network → Interfaces → Add new interface, choose ModemManager or QMI, and enter your carrier's APN." },
  { id: "mwan3", needs: ["luci-app-mwan3"], title: "Set up your second line", how: "Create the second WAN interface, then set priorities in Network → MultiWAN Manager." },

  { id: "stats", needs: ["luci-app-statistics"], title: "Choose your graphs", how: "Statistics → Setup." },
  { id: "nlbwmon", needs: ["luci-app-nlbwmon"], title: "Check usage per device", how: "Services → Bandwidth Monitor. Set the day your billing month starts." },
  { id: "watchcat", needs: ["luci-app-watchcat"], title: "Set the watchdog", how: "Services → Watchcat. Use a generous timeout so a short outage does not cause reboots." },
  { id: "https", needs: ["luci-ssl"], title: "Use the encrypted dashboard", how: "Open https://192.168.1.1. A warning about a self-made certificate is expected." },
];

export function checklistFor(packages) {
  const have = new Set(packages);
  return STEPS.filter((s) => !s.needs || s.needs.some((n) => have.has(n)));
}

export function checklistText(title, steps) {
  return [`After flashing: ${title}`, "Open the dashboard at http://192.168.1.1 (unless you changed the address).", "",
    ...steps.map((s, i) => `${i + 1}. ${s.title}\n   ${s.how}`), ""].join("\n");
}
