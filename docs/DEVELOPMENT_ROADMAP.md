# Roadmap

## Project 04, router ecosystem

| Phase | Status | Next condition |
|---|---|---|
| 1 Hardware identification | R8000 confirmed, four devices to go | Owner connects or reads the labels |
| 2 Firmware research | Done per possible revision | Final choice after phase 1 |
| 3 Architecture | Done | |
| 4 Interface | Working, on real data | |
| 5 Backend | Working, with an OpenWrt adapter | |
| 6 First router (R8000) | Image, tool and way back ready | Owner installs Npcap and presses Install |
| 7 Networking controls | Working on a virtual router | Repeat on the R8000 |
| 8 Security controls | Working on a virtual router | Repeat on the R8000 |
| 9 More routers | Not started | Phase 7 |
| 10 PIX-LINK | Model needed | |
| 11 Reliability testing | Automated tests started | |
| 12 Final ecosystem | Not started | |

## Project 05, manager for existing routers

| Feature | Status |
|---|---|
| Monitoring, Wi-Fi analysis, DNS check, devices, diagnostics, reports | Working |
| Detect model and firmware version | Built for Netgear and Linksys, needs real devices |
| Firmware update check | OpenWrt release only. No vendor lookup |
| Settings backup | Automatic for OpenWrt before each change. Manual export for others. No schedule |
| Review router firewall and settings | Working for OpenWrt |
| Ad and tracker blocking | Working for OpenWrt |
| Change with confirmation and rollback | Working for OpenWrt. Not possible on original firmware |

## Next steps

1. Record the five labels in the app.
2. Connect each router by cable and identify it with its original firmware.
3. Rehearse R8000 recovery detection, then ask for approval to flash.
