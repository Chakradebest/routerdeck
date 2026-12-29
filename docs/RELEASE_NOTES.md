**Install OpenWrt on many more routers.** Search your model under My equipment, and the app says what is possible:

- **Automatic:** the Netgear R8000 and 19 more Netgear models, such as the R6220, R6700 v2, R6800, EX6150 v2, WNDR3800 and Orbi RBR50.
- **Guided:** 191 models of other brands. The app gets and checks the right file, finds your router, opens its page, and takes over when OpenWrt runs.
- **For experts:** OpenWrt exists, but needs a special method, or how to install it is not recorded.
- **Own firmware only:** no OpenWrt exists. The app says so.

It now warns before a file that would cost your router its Wi-Fi, such as for the Linksys E2500 v1 to v3. Earlier versions offered those without a warning.

**Tested:** automatic installation on one real R8000, and with a simulated router. The other 19 are on the tested list of the installation tool's author, not ours. RouterDeck cannot put their original firmware back, so save it first. Installing firmware always carries some risk.

**Downloads:** `windows-setup.exe` for Windows, `mac.dmg` for Mac, `.AppImage` or `.deb` for Linux. The first start shows a warning, because the app has no paid certificate. The README explains what to press.

Netgear's firmware and the Npcap driver are not included, because their licences do not allow it.
