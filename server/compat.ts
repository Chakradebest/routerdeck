import type { Verdict } from './types.ts';

/** Hardware facts verified on 2026-12-24. See docs/HARDWARE_COMPATIBILITY.md for the evidence behind each entry. */
export const OPENWRT_REVIEWED = '25.12.7';
const TOH = 'https://openwrt.org/toh/start';
const DL = 'https://downloads.openwrt.org/releases/25.12.7/targets/';
const FT = 'https://wiki.freshtomato.org/doku.php/hardware_compatibility';

interface Model { id: string; name: string; match: RegExp; revisions: Record<string, Verdict>; unknown: string; labelHint: string }

const e2500Broadcom: Verdict = {
  status: 'experimental', firmware: 'FreshTomato MIPS (Wi-Fi works) or OpenWrt 25.12 (wired only)',
  summary: 'OpenWrt publishes current images, but its hardware table lists both radios as unsupported.',
  wifi: 'Not supported by OpenWrt. FreshTomato uses Broadcom\'s own driver.',
  recovery: 'OpenWrt lists no verified recovery method for v1 to v3. Confirm one before flashing.', sources: [TOH, `${DL}bcm47xx/mips74k/`, FT],
};

export const MODELS: Model[] = [
  {
    id: 'r8000', name: 'Netgear Nighthawk X6 R8000', match: /R8000(?!P)/i, labelHint: 'Underside label. Make sure it says R8000 and not R8000P, which is different hardware.',
    unknown: 'Confirm R8000 or R8000P from the label.',
    revisions: {
      R8000: { status: 'supported', firmware: `OpenWrt ${OPENWRT_REVIEWED} (bcm53xx, netgear_r8000)`, summary: 'Best first candidate: current stable image and a documented Ethernet recovery tool.', wifi: 'brcmfmac driver for the BCM43602 radios. Reports of 5 GHz problems exist for older releases.', recovery: 'nmrpflash over Ethernet, or CFE TFTP with a serial adapter.', sources: [TOH, `${DL}bcm53xx/generic/`, 'https://github.com/jclehner/nmrpflash', FT] },
      R8000P: { status: 'unknown', firmware: 'Not researched for this project', summary: 'Different hardware (bcm4908 family). R8000 images must not be used.', wifi: 'Unknown', recovery: 'Unknown', sources: ['https://github.com/openwrt/openwrt/tree/main/target/linux/bcm4908/image'] },
    },
  },
  {
    id: 'ea6900', name: 'Linksys EA6900', match: /EA6900/i, labelHint: 'Underside label, next to the model number: V1.0, V1.1 or V2.',
    unknown: 'v1.x is Broadcom and v2 is MediaTek. Firmware for one will not run on the other.',
    revisions: {
      'v1.0': { status: 'experimental', firmware: 'FreshTomato ARM', summary: 'OpenWrt support was merged on 3 Dec 2026, exists only in snapshots, and is untested on the stock Linksys bootloader.', wifi: 'Not supported by OpenWrt. FreshTomato supports it.', recovery: 'Stock bootloader keeps two firmware slots, but has a 32 KB NVRAM bug that must be handled before flashing.', sources: ['https://github.com/openwrt/openwrt/commit/5d7eac1ff646008b48272444ec7ba2ff53d7e681', 'https://www.dd-wrt.com/wiki/index.php/Linksys_EA6900', FT] },
      'v1.1': { status: 'experimental', firmware: 'FreshTomato ARM', summary: 'Same position as v1.0. OpenWrt lists v1.1 as untested.', wifi: 'Not supported by OpenWrt. FreshTomato supports it.', recovery: 'Same dual firmware slots and 32 KB NVRAM bug as v1.0.', sources: ['https://www.dd-wrt.com/wiki/index.php/Linksys_EA6900', FT] },
      v2: { status: 'unknown', firmware: 'Keep Linksys firmware', summary: 'MediaTek MT7621 board. No verified third-party firmware was found.', wifi: 'Works on stock firmware', recovery: 'Unknown', sources: ['https://www.dd-wrt.com/wiki/index.php/Linksys_EA6900'] },
    },
  },
  {
    id: 'e2500', name: 'Cisco Linksys E2500', match: /E2500|E5400/i, labelHint: 'Underside label, next to the model number: V1, V2, V2.1, V3 or V4.',
    unknown: 'v1 to v3 are Broadcom and v4 is MediaTek. This decides everything.',
    revisions: {
      v1: e2500Broadcom, v2: e2500Broadcom, 'v2.1': e2500Broadcom, v3: { ...e2500Broadcom, summary: `${e2500Broadcom.summary} v3 has 16 MB flash, twice that of v1 and v2.` },
      v4: { status: 'supported', firmware: `OpenWrt ${OPENWRT_REVIEWED} (ramips/mt76x8, linksys_e5400 image)`, summary: 'Full OpenWrt support including both radios, but installing needs the case opened and a 3.3 V serial adapter.', wifi: 'Supported by the mt76 driver on both bands.', recovery: 'U-Boot TFTP with a serial adapter.', sources: [TOH, `${DL}ramips/mt76x8/`, 'https://forum.openwrt.org/t/support-for-linksys-e2500-v4/56695'] },
    },
  },
  {
    id: 'e900', name: 'Cisco Linksys E900', match: /E900/i, labelHint: 'Underside label. No number after "E900" normally means v1.',
    unknown: 'Only v1 has documented third-party support.',
    revisions: {
      v1: { status: 'eol', firmware: 'FreshTomato MIPS', summary: 'OpenWrt ended at 22.03.7. With 8 MB flash and 32 MB RAM it is the most limited router here.', wifi: 'Not supported by OpenWrt. FreshTomato supports it.', recovery: 'OpenWrt lists the recovery method as unknown.', sources: [TOH, FT] },
      Other: { status: 'unknown', firmware: 'Keep Linksys firmware', summary: 'No support information was found for this revision.', wifi: 'Unknown', recovery: 'Unknown', sources: [TOH] },
    },
  },
  {
    id: 'pixlink', name: 'PIX-LINK repeater', match: /PIX-?LINK|LV-(WR|AC|UE)\d/i, labelHint: 'Rear label, usually LV-WRxx or LV-ACxx. Also note the firmware version shown on its status page.',
    unknown: 'The exact model is needed. PIX-LINK sells more than 20 models with undocumented chipsets.',
    revisions: {
      'LV-WR21Q': { status: 'vendor-only', firmware: 'No verified alternative', summary: 'CVE-2025-12386: the device information page needs no login (confirmed on V108_108). No fix is known.', wifi: 'Stock only', recovery: 'Unknown', sources: ['https://cert.pl/en/posts/2026/01/CVE-2025-12386'] },
      'LV-WR22': { status: 'vendor-only', firmware: 'No verified alternative', summary: 'CVE-2024-46280: Telnet is on with a weak root account that cannot be changed. Best retired.', wifi: 'Stock only', recovery: 'Unknown', sources: ['https://nvd.nist.gov/vuln/detail/CVE-2024-46280'] },
      'LV-WR09': { status: 'vendor-only', firmware: 'No verified alternative', summary: 'MediaTek MT7628KN with only 8 MB RAM, far below what current OpenWrt needs.', wifi: 'Stock only', recovery: 'Unknown', sources: ['https://techinfodepot.shoutwiki.com/wiki/PIX-LINK_LV-WR09_v1'] },
      Other: { status: 'unknown', firmware: 'Keep stock firmware', summary: 'Record the exact model in the notes so it can be researched.', wifi: 'Unknown', recovery: 'Unknown', sources: ['https://techinfodepot.shoutwiki.com/wiki/PIX-LINK'] },
    },
  },
  {
    id: 'other', name: 'Other OpenWrt router', match: /./, labelHint: 'For any other spare router that already runs OpenWrt.',
    unknown: 'Can be managed once it runs OpenWrt. Check its support on openwrt.org first.', revisions: {},
  },
];

export const modelById = (id: string) => MODELS.find((m) => m.id === id);
export const isKnownRevision = (id: string, revision: string) => revision === '' || Object.hasOwn(modelById(id)?.revisions ?? {}, revision);

export function verdictFor(id: string, revision: string): Verdict {
  const model = modelById(id);
  if (!model) throw new Error(`Unknown model ${id}`);
  const hit = isKnownRevision(id, revision) ? model.revisions[revision] : undefined;
  return hit ?? { status: 'unknown', summary: model.unknown, firmware: 'Undecided until the revision is verified', wifi: 'Undecided', recovery: 'Undecided', sources: [] };
}
