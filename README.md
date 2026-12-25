# RouterDeck

A Windows app that monitors a home network and manages spare OpenWrt routers, with every change confirmed and automatically undone if it goes wrong. It also tracks a project to give several old routers better firmware.

It combines two projects:

- **Project 05, manager for existing routers:** working.
- **Project 04, custom router ecosystem:** controls work on a virtual OpenWrt router. No physical router has been flashed.

## What works

| Feature | Notes |
|---|---|
| Internet and router delay, jitter and loss | One ping to each every 10 seconds, 30 days of history |
| Wi-Fi scan, signal, channel load, interference | Recognises your own access points and leaves them out of the load |
| Connected devices and network map | New arrivals are announced after the first scan |
| Bandwidth | This PC only |
| DNS check | Speed, ad blocking, invented answers |
| Security findings | Wi-Fi security, look-alike networks, Windows Firewall, DNS, UPnP |
| Diagnostics | Ping, DNS lookup, trace route |
| Router records | Firmware verdict per hardware revision, with sources |
| Identify a router without a login | Proven on a real Netgear R8000. The Linksys method is tested against simulated devices only |
| Firmware installation | Netgear R8000 only: OpenWrt, or back to Netgear's own. No Netgear login needed. **Not yet run on the real router** |
| Filtering | Switches for ads, trackers, malware, adult sites, gambling, social networks and more, plus your own lists |
| Protection | Firewall review and fixes, shield against malicious addresses, device check for open services |
| Wi-Fi | WPA2, WPA3, both, WPA/WPA2 or Enhanced Open, guest network, password generator |
| Operating modes | Router, repeater, extender, access point, switch |
| WireGuard VPN | From your provider's file |
| Timed rollback | The router undoes a change by itself unless you keep it within 90 seconds |
| Help | Step-by-step guides, every page explained, problem solving, and progress from beginner to pro |
| Connection guide | Live steps for plugging in a spare router |
| Backup vault | Stores exported settings files with revision and SHA-256 |
| Reports | Markdown, with an option that removes names and addresses |

## What it does not do

It installs firmware on the Netgear R8000 only, and never signs in to a router with original firmware or FreshTomato. The main router is protected by its hardware address: the app refuses to open its management page. It is not a virus scanner, and mesh mode is not built.

## Install

Needs Windows 11, an English netsh and [Node.js 24 or newer](https://nodejs.org).

```powershell
npm ci
npm test
npm run build
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

Then open **RouterDeck** from the Start menu. See [INSTALLATION.md](docs/INSTALLATION.md) for updating and removal.

## Built on

[OpenWrt](https://openwrt.org), [adblock and banIP](https://github.com/openwrt/packages) by Dirk Brenken, blocklists by [AdGuard](https://github.com/AdguardTeam/AdGuardSDNSFilter), [HaGeZi](https://github.com/hagezi/dns-blocklists), [OISD](https://oisd.nl), [CERT Polska](https://cert.pl) and others, [nmrpflash](https://github.com/jclehner/nmrpflash), and the EFF word list (CC BY 3.0 US). The router and the app download these from their own projects. Each keeps its own licence.

## Documentation

[Connecting routers](docs/CONNECTING_ROUTERS.md) · [Hardware inventory](docs/HARDWARE_INVENTORY.md) · [Compatibility](docs/HARDWARE_COMPATIBILITY.md) · [Firmware matrix](docs/FIRMWARE_MATRIX.md) · [System architecture](docs/SYSTEM_ARCHITECTURE.md) · [Network architecture](docs/NETWORK_ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Recovery](docs/RECOVERY_GUIDE.md) · [API](docs/API_DOCUMENTATION.md) · [Roadmap](docs/DEVELOPMENT_ROADMAP.md) · [Testing](docs/TESTING_REPORT.md) · [Changelog](docs/CHANGELOG.md)
