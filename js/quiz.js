// "Help me choose": each answer adds packages and says why.
const pick = (id, reason) => ({ id, reason });
const no = { label: "No", picks: [] };

export const QUESTIONS = [
  { id: "lag", ask: "Do you play online games or make video calls?", options: [
    { label: "Yes", picks: [pick("luci-app-sqm", "keeps calls and games smooth while others download")] }, no ] },
  { id: "ads", ask: "Want fewer ads and trackers on every device at home?", options: [
    { label: "Yes", picks: [pick("luci-app-adblock-fast", "blocks ads and trackers for all devices")] }, no ] },
  { id: "dns", ask: "Do you want to hide which website names you look up from your internet provider?", options: [
    { label: "Yes", picks: [pick("luci-app-https-dns-proxy", "encrypts website name lookups")] }, no ] },
  { id: "home", ask: "Do you want to reach your home network while you are away?", options: [
    { label: "Yes", picks: [
      pick("luci-proto-wireguard", "lets you connect home securely"),
      pick("luci-app-ddns", "finds your home when its IP address changes")] }, no ] },
  { id: "vpn", ask: "Do you pay for a VPN service that you want the router to use?", options: [
    { label: "Yes, with WireGuard", picks: [
      pick("luci-proto-wireguard", "connects the router to your VPN provider"),
      pick("luci-app-pbr", "chooses which devices use the VPN")] },
    { label: "Yes, OpenVPN only", picks: [
      pick("luci-app-openvpn", "the settings page for your VPN"),
      pick("openvpn-openssl", "runs the OpenVPN connection"),
      pick("luci-app-pbr", "chooses which devices use the VPN")] },
    no ] },
  { id: "usb", ask: "Will you plug a USB drive into the router to share files?", options: [
    { label: "Yes (my router has a USB port)", picks: [
      pick("kmod-usb-storage", "lets the router see the drive"),
      pick("block-mount", "mounts the drive at startup"),
      pick("kmod-fs-ext4", "reads Linux-formatted drives"),
      pick("kmod-fs-exfat", "reads drives shared with Windows or Mac"),
      pick("luci-app-ksmbd", "shares the drive over your network")] },
    no ] },
  { id: "tether", ask: "Will a phone provide the router's internet over a USB cable?", options: [
    { label: "Android phone", picks: [pick("kmod-usb-net-rndis", "uses your Android phone's internet")] },
    { label: "iPhone", picks: [
      pick("kmod-usb-net-ipheth", "uses your iPhone's internet"),
      pick("usbmuxd", "pairs the router with your iPhone")] },
    no ] },
  { id: "travel", ask: "Will this router travel with you to hotels or cafes?", options: [
    { label: "Yes", picks: [pick("luci-app-travelmate", "connects to hotel Wi-Fi and shares it")] }, no ] },
  { id: "later", ask: "Might you want to add more software later, without reflashing?", options: [
    { label: "Yes or not sure", picks: [pick("luci-app-package-manager", "adds software from the dashboard")] }, no ] },
];

/** `answers` maps question id to option index. Each package is listed once. */
export function recommend(answers) {
  const found = new Map();
  for (const q of QUESTIONS) {
    for (const p of q.options[answers[q.id]]?.picks || []) {
      if (!found.has(p.id)) found.set(p.id, p);
    }
  }
  return [...found.values()];
}
