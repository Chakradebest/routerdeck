# RouterDeck

A Windows app that inspects and monitors home network equipment without changing it. It also tracks a project to give several old routers better firmware.

It combines two projects:

- **Project 05, manager for existing routers:** working first milestone, read-only.
- **Project 04, custom router ecosystem:** research and architecture done, no router flashed.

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
| Identify a router without a login | Netgear and Linksys methods. Tested against simulated devices only |
| Backup vault | Stores exported settings files with revision and SHA-256 |
| Reports | Markdown, with an option that removes names and addresses |

## What it does not do

It never logs in to a router, changes a setting or flashes firmware. The main router is protected: the app refuses to open its management page. Features that need a managed router are listed as unavailable in the app.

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

[Hardware inventory](docs/HARDWARE_INVENTORY.md) · [Compatibility](docs/HARDWARE_COMPATIBILITY.md) · [Firmware matrix](docs/FIRMWARE_MATRIX.md) · [System architecture](docs/SYSTEM_ARCHITECTURE.md) · [Network architecture](docs/NETWORK_ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Recovery](docs/RECOVERY_GUIDE.md) · [API](docs/API_DOCUMENTATION.md) · [Roadmap](docs/DEVELOPMENT_ROADMAP.md) · [Testing](docs/TESTING_REPORT.md) · [Changelog](docs/CHANGELOG.md)
