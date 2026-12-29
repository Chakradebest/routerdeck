# Hardware compatibility report

Researched 24 December 2026. The current OpenWrt release is 25.12.7.

**Confirmed** means published by the firmware project itself. **Reported** means community sources. **Unknown** means no reliable source was found.

The OpenWrt wiki pages sit behind a bot check and were not read directly. OpenWrt facts come from its source code, download server and hardware data export.

## Netgear R8000: best first candidate

- **Confirmed:** current stable image `netgear_r8000-squashfs.chk` in [25.12.7](https://downloads.openwrt.org/releases/25.12.7/targets/bcm53xx/generic/), and in 24.10.8 and 23.05.6.
- **Confirmed:** the image includes the open `brcmfmac` driver for its BCM43602 radios.
- **Confirmed:** [nmrpflash](https://github.com/jclehner/nmrpflash) names the R8000 as a working device. It reflashes over Ethernet without opening the case, as long as the bootloader is intact.
- **Reported:** 5 GHz problems [in 2017](https://lists.infradead.org/pipermail/lede-bugs/2017-February/002999.html) and [no Wi-Fi on 21.02](https://forum.openwrt.org/t/netgear-r8000-openwrt-21-02-0-0-no-wifi-for-5ghz-and-2-4ghz-bands/107486). No report for 25.12 was found. A sibling with the same radios has [all three working on 25.12](https://forum.openwrt.org/t/supercharged-router-openwrt-25-12-on-the-asus-rt-ac3200-both-5-ghz-radios-at-40-mhz/255481), some at 40 MHz only.
- **Found by testing OpenWrt 25.12.7:** all radios need the same country code, or Wi-Fi stays off. RouterDeck handles this. It matters here because of the three radios.
- **Fallback:** FreshTomato ARM. Its table warns not to enable JFFS on builds before 2022.3, because that deletes a partition.
- **Reported:** V1.0.5.88, released in October 2024 for security fixes, was [called the most current version](https://community.netgear.com/discussions/home-wifi-routers-nighthawk/new---r8000-firmware-version-1-0-5-88-released/2400832) by a Netgear community moderator in February 2025. Netgear's [support page](https://support.netgear.com/support/product/r8000) lists it as the latest and the product as End of Service. The project's R8000 runs this version.
- **WPA3, reported:** often broken with this router's Broadcom driver. Its radios should use WPA2 until tested.
- **Installation:** RouterDeck uses the bootloader's recovery protocol through nmrpflash, so Netgear's update page and login are not involved.

## Linksys EA6900

- **v1.x, confirmed:** OpenWrt support was [merged on 3 December 2026](https://github.com/openwrt/openwrt/commit/5d7eac1ff646008b48272444ec7ba2ff53d7e681). It exists in snapshots only, without Wi-Fi. The experimental driver [b43-next](https://github.com/aleferri/b43-next) [runs both radios](https://github.com/egc112/Broadcom/tree/main/linksys-ea6900) in custom builds. It was tested on one unit with a replaced bootloader, and units with the stock bootloader are stated as untested.
- **v1.x, confirmed:** FreshTomato lists v1 and v1.1, with a warning about a 32 KB NVRAM bug in the bootloader.
- **v1.x, reported:** the stock bootloader keeps two firmware slots and swaps after three failed boots. Recent Linksys firmware must be rolled back before third-party images are accepted ([DD-WRT wiki](https://www.dd-wrt.com/wiki/index.php/Linksys_EA6900)).
- **v2:** MediaTek hardware. No verified third-party firmware found.
- Replacing the bootloader is a documented workaround for the NVRAM bug, but a failed attempt can kill the router. This project avoids it.

## Linksys E2500

- **v1 to v3, confirmed:** current OpenWrt images exist, but OpenWrt lists **both radios as unsupported**. That leaves a 100 Mb wired device.
- **v1 to v3, confirmed:** FreshTomato MIPS supports them, with a 32 KB NVRAM limit.
- **v4, confirmed:** OpenWrt supports it, including both radios, using the image named `linksys_e5400` in [ramips/mt76x8](https://downloads.openwrt.org/releases/25.12.7/targets/ramips/mt76x8/). Installing needs the case opened and a serial adapter.

## Linksys E900

- **v1, confirmed:** last OpenWrt release was 22.03.7, and its Wi-Fi never worked. FreshTomato MIPS lists the E900 as supported.
- 32 MB RAM and 8 MB flash rule out current OpenWrt.
- **Other revisions:** unknown.

## PIX-LINK repeater

- No PIX-LINK model appears in OpenWrt's device list or source tree.
- LV-WR09 v1 is listed with an MT7628KN chip and only 8 MB RAM ([TechInfoDepot](https://techinfodepot.shoutwiki.com/wiki/PIX-LINK_LV-WR09_v1)). Current OpenWrt cannot run on that.
- **LV-WR21Q:** [CVE-2025-12386](https://cert.pl/en/posts/2026/01/CVE-2025-12386), an information page that needs no login. No fix known.
- **LV-WR22:** [CVE-2024-46280](https://nvd.nist.gov/vuln/detail/CVE-2024-46280), Telnet with a weak root account that cannot be changed.
- Realistic outcome: better setup instructions, diagnostics from the PC and stored settings. New firmware is unlikely.

## Which router first

| Criterion | R8000 | EA6900 v1.x | E2500 v4 | E2500 v1–v3 | E900 |
|---|---|---|---|---|---|
| Current stable OpenWrt | Yes | No | Yes | Yes | No |
| Wi-Fi on OpenWrt | Yes | No | Yes | No | No |
| Recovery without opening | Yes | Partly | No | Unknown | Unknown |
| Room for VPN and ad blocking | Yes | Yes | Limited | Limited | No |

**The R8000**, once its label and power supply are verified.
