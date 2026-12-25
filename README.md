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
| OpenWrt controls | Firewall review and fixes, ad blocking, Wi-Fi, guest network, WireGuard, router / access point / switch mode |
| Timed rollback | The router undoes a change by itself unless you keep it within 90 seconds |
| Help | Step-by-step guides, every page explained, problem solving, and progress from beginner to pro |
| Connection guide | Live steps for plugging in a spare router |
| Backup vault | Stores exported settings files with revision and SHA-256 |
| Reports | Markdown, with an option that removes names and addresses |

## What it does not do

It never flashes firmware, and never signs in to a router with original firmware or FreshTomato. The main router is protected by its hardware address: the app refuses to open its management page. Repeater, bridge and mesh modes are not built.

## Install

Needs Windows 11, an English netsh and [Node.js 24 or newer](https://nodejs.org).

```powershell
npm ci
npm test
npm run build
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

Then open **RouterDeck** from the Start menu. See [INSTALLATION.md](docs/INSTALLATION.md) for updating and removal.

## Documentation

[Connecting routers](docs/CONNECTING_ROUTERS.md) · [Hardware inventory](docs/HARDWARE_INVENTORY.md) · [Compatibility](docs/HARDWARE_COMPATIBILITY.md) · [Firmware matrix](docs/FIRMWARE_MATRIX.md) · [System architecture](docs/SYSTEM_ARCHITECTURE.md) · [Network architecture](docs/NETWORK_ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Recovery](docs/RECOVERY_GUIDE.md) · [API](docs/API_DOCUMENTATION.md) · [Roadmap](docs/DEVELOPMENT_ROADMAP.md) · [Testing](docs/TESTING_REPORT.md) · [Changelog](docs/CHANGELOG.md)
