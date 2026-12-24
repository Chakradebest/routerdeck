# Roadmap

## Project 04, router ecosystem

| Phase | Status | Next condition |
|---|---|---|
| 1 Hardware identification | Researched, **labels not checked** | Owner records all revisions |
| 2 Firmware research | Done per possible revision | Final choice after phase 1 |
| 3 Architecture | Done | |
| 4 Interface | Working, on real data | |
| 5 Backend | Working. Router adapters not started | OpenWrt test system |
| 6 First router (R8000) | Not started | Label, power, stock image, owner's approval |
| 7 Networking controls | Not started | Phase 6 |
| 8 Security controls | Read-only findings only | Phase 6 |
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
| Settings backup | Manual export, then stored. No automatic export |
| Review router firewall and settings | Not started, needs a router login |
| Ad and tracker blocking | Detected and advised, not set up |
| Change with confirmation and rollback | Designed, not built. The app makes no changes |

## Next steps

1. Record the five labels in the app.
2. Build the OpenWrt adapter against a virtual OpenWrt system: read-only first, then changes with timed rollback.
3. Rehearse R8000 recovery detection, then ask for approval to flash.
