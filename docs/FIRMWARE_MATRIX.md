# Firmware selection matrix

No recommendation applies until the hardware revision is read from the label.

| Device | Recommended | Status | Role | Main limits |
|---|---|---|---|---|
| R8000 | OpenWrt 25.12.x | Supported | Lab router, first managed device | 5 GHz quality to be measured. No hardware NAT claim made |
| EA6900 v1.x | Keep stock now, then FreshTomato ARM | Experimental | Second access point | NVRAM bug, old 2.6.36 kernel |
| EA6900 v2 | Keep stock | Unknown | Access point | No verified alternative |
| E2500 v4 | OpenWrt 25.12.x | Supported, hard to install | Small access point | Serial adapter, 100 Mb ports |
| E2500 v1–v3 | FreshTomato MIPS | Supported by FreshTomato | Access point or bridge | 100 Mb ports, old kernel. OpenWrt has no Wi-Fi here |
| E900 v1 | FreshTomato MIPS, or retire | Limited | Isolated experiments | 32 MB RAM, 2.4 GHz only |
| PIX-LINK | Keep stock, or retire | Stock only | Repeater | Possible unpatched flaws |

## Firmware families compared

| | OpenWrt | FreshTomato | DD-WRT | Stock |
|---|---|---|---|---|
| Security updates | Regular releases | Active, 2026.6 is current | Frequent builds, no stable releases | Ended or unknown |
| Kernel on these devices | 6.12 | 2.6 with vendor driver | Varies | 2.6 era |
| Broadcom Wi-Fi | R8000 only | All listed models | Most | Yes |
| Structured management API | Yes, ubus over HTTP | No, SSH and web forms | No, SSH | Partly |
| Built-in rollback | Yes, `uci apply` with a timer | No | No | No |

OpenWrt is preferred where Wi-Fi works, because its API and timed rollback make safe remote changes possible. FreshTomato fills in where only Broadcom's closed driver works. A custom Linux build is not justified: it would inherit the same driver gap with none of the maintenance.

Routers on a 2.6 kernel should stay behind another firewall and never face the internet.

## Downloads

Get images only from [downloads.openwrt.org](https://downloads.openwrt.org) or [freshtomato.org](https://freshtomato.org), and compare the SHA-256 before use.
