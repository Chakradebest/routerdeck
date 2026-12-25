# Hardware inventory

The R8000 has identified itself over the network (see below). The others have not been checked yet. Values come from public databases and apply only once the label confirms the revision.

| Device | Possible hardware | CPU | RAM | Flash | Wi-Fi | Ethernet |
|---|---|---|---|---|---|---|
| Netgear R8000 | One known family. The R8000**P** is a different router | BCM4709A0, 2 × 1 GHz | 256 MB | 128 MB NAND | 3 radios, BCM43602, AC3200 | 5 × 1 Gb |
| Linksys EA6900 | v1.0, v1.1 | BCM4708, 2 × 800 MHz | 256 MB | 128 MB NAND | 2 radios, BCM4360, AC1900 | 5 × 1 Gb |
| | v2 | MediaTek MT7621 | Unknown | Unknown | Unknown | Unknown |
| Linksys E2500 | v1, v2, v2.1 | BCM5358, 300 MHz | 64 MB | 8 MB | 2 radios, N600 | 5 × 100 Mb |
| | v3 | BCM5358UB0, 500 MHz | 64 MB | 16 MB | 2 radios, N600 | 5 × 100 Mb |
| | v4 | MT7628DAN, 580 MHz | 64 MB | 16 MB | MT7628 + MT7612E, 2.4 GHz N and 5 GHz AC | 5 × 100 Mb |
| Linksys E900 | v1 | BCM5357C0 or BCM53572 (sources differ), 300 MHz | 32 MB | 8 MB | 1 radio, 2.4 GHz N | 5 × 100 Mb |
| PIX-LINK | More than 20 models | Unknown | Unknown | Unknown | Unknown | Unknown |

Sources: OpenWrt Table of Hardware ([data export](https://openwrt.org/toh.json)), [DeviWiki](https://deviwiki.com/wiki/Netgear_R8000), [FreshTomato](https://wiki.freshtomato.org/doku.php/hardware_compatibility), [TechInfoDepot](https://techinfodepot.shoutwiki.com/wiki/PIX-LINK).

## Confirmed on the actual devices

| Device | Confirmed | How |
|---|---|---|
| Netgear R8000 | Model R8000, not R8000P. Firmware V1.0.5.88_10.1.88 | The router's own information page, 24 December 2026 |

## Still to verify by hand

| Check | Why it matters |
|---|---|
| **R8000: voltage printed on the router and on its adapter** | Sources conflict: OpenWrt lists 19 V 3.16 A, DeviWiki lists 12 V 5 A. **The label decides. Do not power it with a mismatched adapter.** |
| EA6900: V1.0, V1.1 or V2 | v1.x is Broadcom, v2 is MediaTek |
| EA6900: installed firmware version | New Linksys versions block third-party images |
| E2500: V1 to V4 | Decides whether OpenWrt can use the radios |
| E900: revision | Only v1 is documented |
| PIX-LINK: model and firmware version | Two models have published security flaws |
| All: do they power on, and is the login known? | A dead or locked unit changes the order of work |
| Tools: 3.3 V USB serial adapter, spare Ethernet cable, a PC with an Ethernet port | Needed for recovery |

## Excluded

The Sercomm main router is not a project device. See [NETWORK_ARCHITECTURE.md](NETWORK_ARCHITECTURE.md).
