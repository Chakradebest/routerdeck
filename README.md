<img src="design/icons/png/signature.png" width="96" alt="">

# RouterDeck

Set up, protect and understand your routers. A free, offline and open source desktop app for Windows, Mac and Linux.

- **One next step at a time.** Plug a router in, and the app finds out what it is and guides you until it is done.
- **For beginners and professionals.** Switch between Simple and Pro whenever you like.
- **Safe to try.** A change on a router undoes itself unless you keep it. Your main router is never touched.

## What it does

| | |
|---|---|
| **Any router** | Looks up 3,186 models from 450 brands and tells you what each can do |
| **Netgear R8000** | Installs OpenWrt from the app, without a Netgear login, and can go back |
| **Routers with OpenWrt** | Wi-Fi, WPA2 and WPA3, filtering, protection, guest network, VPN, and router, repeater, extender or access point mode |
| **Other routers** | Step-by-step help for using them with their own firmware |
| **Your network** | Devices, speed, Wi-Fi around you, a safety checkup and tests |
| **Your taste** | 12 themes, light and dark, 8 app icons |

## Install

Download the file for your computer from [Releases](https://github.com/Chakradebest/routerdeck/releases). Nothing else is needed.

| Computer | File | First start |
|---|---|---|
| Windows 10 or 11 | `windows-setup.exe` | "Windows protected your PC": choose **More info**, then **Run anyway** |
| Mac | `mac.dmg` | Drag it to Applications. If macOS refuses, open System Settings > Privacy & Security and choose **Open Anyway** |
| Linux | `.AppImage` or `.deb` | AppImage: allow it to run as a program first |

The warnings appear because the app has no paid certificate.

**Only when you replace the firmware of an R8000,** the app also downloads Netgear's own firmware as your way back, and on Windows asks you to install the free [Npcap](https://npcap.com) driver. Their licences do not allow anyone else to include them. This step works on Windows and Linux.

## Good to know

- Tested on real hardware: installing OpenWrt on one R8000, and extender mode with its own Wi-Fi. Everything else was tested on a virtual router. See the [testing report](docs/TESTING_REPORT.md).
- It is not a virus scanner.
- Accounts and access from outside your home are planned for version 3.

## For developers

Node.js 24. `npm ci`, `npm test`, `npm run app`. Installers: run the Release workflow, or `npm run dist` for your own system.

[Architecture](docs/SYSTEM_ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [API](docs/API_DOCUMENTATION.md) · [Compatibility](docs/HARDWARE_COMPATIBILITY.md) · [Recovery](docs/RECOVERY_GUIDE.md) · [Roadmap](docs/DEVELOPMENT_ROADMAP.md) · [Changelog](docs/CHANGELOG.md)

Built with OpenWrt, adblock and banIP by Dirk Brenken, nmrpflash, Electron, and blocklists by AdGuard, HaGeZi, OISD and others. Router list: OpenWrt Table of Hardware (CC BY-SA 4.0) and FreshTomato. Not made or approved by the router brands named here.

## Licence

[MIT](LICENSE). You may use, change and share it, also commercially, as long as the licence text stays with it. Parts by others keep their own terms: see [THIRD_PARTY.md](THIRD_PARTY.md).

The app comes without warranty. Replacing a router's firmware can make it unusable, and is at your own risk. Use it only on routers that are yours.
