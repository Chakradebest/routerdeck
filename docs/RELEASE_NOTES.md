Repeaters, mesh systems, access points and switches are now part of RouterDeck.

- **331 devices checked by name**, from TP-Link, ASUS, NETGEAR, D-Link, Linksys, Huawei, Ubiquiti, MikroTik, Cisco and others.
- **Steps for each type:** repeat your Wi-Fi, set up a mesh, connect a switch, or open its settings.
- **Recognises what you already have:** equipment on your network that shows its model name can be added with one press.
- **Honest answers:** the app says whether OpenWrt supports your exact version, or whether you should keep the original firmware.
- Your data from earlier versions stays.

RouterDeck fully controls routers that run OpenWrt. For all other devices it explains the steps and opens the device's own page. These models were not tested one by one.

**Also new since 1.0.0**
- Replace the firmware of a Netgear R8000 from Linux too, without Npcap. OpenWrt and the installation tool are included.
- Get firmware for any router: finds the exact OpenWrt file among 2,165 models, downloads and checks it. You install it on the router's own page.
- "Keep your internet on Wi-Fi" works with one button on Linux.

**Tested:** the Linux installation with the real tool against a simulated R8000. The Windows installation on a real one. The Linux installation has not been tried on a real R8000 yet.

**Downloads:** `windows-setup.exe` for Windows, `mac.dmg` for Mac, `.AppImage` or `.deb` for Linux. The first start shows a warning, because the app has no paid certificate. The README explains what to press.

Netgear's firmware and the Npcap driver are not included, because their licences do not allow it. The app gets Netgear's firmware from Netgear when you replace an R8000's firmware.
