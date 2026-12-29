# Changelog

## 1.5.0, 29 December 2026

- **Controls older Cisco and Linksys routers with their own firmware,** such as the E2500: Wi-Fi, router password, connected devices and restart. They are recognised by themselves.
- **One button makes such a router an extender by cable:** it gets a free address on your home network and stops giving out addresses.
- A router password change is only reported when the router accepts the new password.

## 1.4.0, 29 December 2026

- **Automatic OpenWrt installation for 19 more Netgear models,** such as the R6220, R6700 v2, R6800, EX6150 v2, WNDR3800 and Orbi RBR50. The router has to name its exact model itself.
- **Guided installation for 191 models of other brands** that accept OpenWrt on their own update page: the app gets and checks the file, finds the router, opens its page, and takes over when OpenWrt runs.
- Each model is marked as automatic, guided, for experts, or own firmware only.
- Fixed: files that would cost a router its Wi-Fi, such as for the E2500 v1 to v3, were offered without a warning.

## 1.3.0, 29 December 2026

- **Controls Linksys routers without replacing their firmware:** Wi-Fi, guest network, router password, connected devices and restart. For models with the Linksys Smart Wi-Fi interface, such as the EA6900.
- A spare router can also be found through its own Wi-Fi, for when its network ports do not work.
- Every change is read back from the router, and the earlier settings can be put back with one press.
- Corrected: Wi-Fi of the EA6900 v1 can work with OpenWrt, but only in custom builds with an experimental driver.

## 1.2.0, 28 December 2026

- 331 devices from 29 brands, checked by name: routers, mesh systems, repeaters, access points and switches, each with steps for its type.
- Search by type of device.
- Equipment already on the network is recognised by name. It can be added or hidden.
- Models that OpenWrt supports only in some versions now ask for the version first.
- Equipment that works can be marked as done.
- Fixed: the Linksys RE9000 was taken for an E900.

## 1.1.0, 28 December 2026

- **Replace the firmware of an R8000 from Linux too.** No Npcap needed. OpenWrt and the installation tool come with the Linux installers.
- **Get firmware for any router:** finds the exact OpenWrt file among 2,165 models and checks it, and says plainly when a router, extender or switch has none.
- "Keep your internet on Wi-Fi" now works with one button on Linux.
- Open source under the MIT licence.

## 1.0.0, 25 December 2026

- Desktop app for Windows, macOS and Linux. No Node.js or browser needed.
- New layout with four places, one next step per router, and Simple and Pro levels.
- Catalogue of 3,186 routers from OpenWrt's hardware table, and automatic discovery on the cable.
- Any number of routers, of any brand.
- OpenWrt for the R8000 and the installation tool come with the Windows installer.
- 12 themes, 8 app icons, optional background watching, start with the computer, and stored sign-in protected by the system.

## 0.4.1, 24 December 2026

- Set up all Wi-Fi at once: one form for every free radio, with fixed channels each radio supports.
- The radio that is joined to another network is shown as busy and can no longer be edited by mistake.
- First installation on a physical R8000 succeeded, and it joined a home network in extender mode.

## 0.4.0, 24 December 2026

- Install firmware: puts OpenWrt or Netgear's own firmware on the R8000 over the cable, without a Netgear login. Files, board and checksums are verified first.
- Filtering with 11 list switches, safe search, forced DNS, own blocked and allowed sites. Failed lists are retried and reported.
- Shield against malicious addresses, and a check of home devices for open services.
- Repeater and extender modes, five types of Wi-Fi security, password generator, router password change.
- After a Wi-Fi change the app checks that the network is really on air before you decide.

## 0.3.0, 24 December 2026

- Help page with guides, page explanations, problem solving, word list, search and real progress. Every page links to its own help.
- Inspect shows that it is working, then a clear result and the next step. Before, the answer was easy to miss.
- First physical router identified: a Netgear R8000.

## 0.2.0, 24 December 2026

- OpenWrt controls: firewall review and fixes, ad blocking, Wi-Fi, guest network, WireGuard, operating mode.
- Every change is previewed, backed up, confirmed, and undone by the router unless kept.
- Connection guide for spare routers, with a warning when one takes over the PC's internet route.
- The main network is recognised by its router's hardware address.
- Long-range charts load 2.6 times faster, refresh every 5 minutes instead of every 10 seconds, and no longer blank out around a lost reply.

## 0.1.0, 24 December 2026

- First read-only release: monitoring, Wi-Fi analysis, devices, diagnostics, security findings, router records, backup vault and reports.
- Hardware and firmware research for all five project devices.
