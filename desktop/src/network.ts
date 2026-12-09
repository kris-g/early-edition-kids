/** This computer's address on the home network, for the Kindle's and the iPad's Server address. */

import type { NetworkInterfaceInfo } from "node:os";

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

/** Private IPv4 ranges a home router hands out. */
function isPrivate(address: string): boolean {
  const [a, b] = address.split(".").map(Number);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Virtual adapters (VPNs, Docker, VMs) whose address a Kindle could not reach. */
const VIRTUAL = /^(utun|tun|tap|docker|br-|veth|vmnet|vboxnet|virbr|zt|tailscale|wg|llw|awdl|bridge)|vethernet|virtualbox|vmware|hyper-v/i;

/**
 * The best IPv4 address to give the Kindle: a private address on a real adapter, preferring the
 * usual Wi-Fi and Ethernet names. null when there is none (no network).
 */
export function lanAddress(interfaces: Interfaces): string | null {
  const candidates: { name: string; address: string }[] = [];
  for (const [name, infos] of Object.entries(interfaces)) {
    for (const info of infos ?? []) {
      if (info.family !== "IPv4" || info.internal || info.address.startsWith("169.254.")) continue;
      candidates.push({ name, address: info.address });
    }
  }
  const score = (c: { name: string; address: string }) =>
    (isPrivate(c.address) ? 4 : 0) + (VIRTUAL.test(c.name) ? 0 : 2) + (/^(en|eth|wl|wi-?fi|ethernet)/i.test(c.name) ? 1 : 0);
  candidates.sort((x, y) => score(y) - score(x));
  return candidates[0]?.address ?? null;
}
