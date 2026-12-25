# Roadmap

## Project 04, router ecosystem

| Phase | Status | Next condition |
|---|---|---|
| 1 Hardware identification | R8000 confirmed, four devices to go | Owner connects or reads the labels |
| 2 Firmware research | Done per possible revision | Final choice after phase 1 |
| 3 Architecture | Done | |
| 4 Interface | Working, on real data | |
| 5 Backend | Working, with an OpenWrt adapter | |
| 6 First router (R8000) | Done. OpenWrt installed, extender mode works | |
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

## Version 3: accounts and access from anywhere

Not started. The plan is a private tunnel between your devices, such as WireGuard, instead of opening a router to the internet. Before building it, these need decisions: who runs the meeting point, two-step sign-in, how a lost phone is locked out, and which changes are allowed from afar.

## Next steps

1. Connect the EA6900, E2500, E900 and PIX-LINK and record what they report.
2. Try repeater mode and filtering on the real R8000.
3. Add installation for more routers, one at a time, each with a checked way back.
