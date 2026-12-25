# Connecting a spare router

The routers do not need internet. A cable to this PC is enough. The app does all of this under **My routers > Add a router**. This page explains what happens.

1. **Keep Wi-Fi as the PC's internet.** Windows prefers a cable even when the router behind it has no internet. Run once in PowerShell as administrator:
   ```powershell
   Set-NetIPInterface -InterfaceAlias "Ethernet" -InterfaceMetric 500
   ```
   To go back: `Set-NetIPInterface -InterfaceAlias "Ethernet" -AutomaticMetric Enabled`
2. **Check the power adapter** against the router's label.
3. **Cable from the PC to a numbered LAN port**, not the Internet or WAN port. Power on and wait two minutes.
4. **Open `http://192.168.1.1`** or the address the app shows. If the old password is unknown, hold Reset for about 10 seconds. That erases its settings.
5. **In RouterDeck, open Routers:** enter the address, tick "This is a spare router", save, then Inspect.

## Rules

- One router at a time. Several use the same address.
- Never connect a spare router's LAN port to the main router while it is in router mode.
- If a spare router needs internet: main router LAN port to spare router **WAN** port. The main router's settings stay as they are.
- A PIX-LINK has its own Wi-Fi name. Joining it takes the PC off the internet meanwhile.

## What each firmware allows

| Firmware on the router | In RouterDeck |
|---|---|
| Netgear or Linksys original | Identify model and firmware version |
| FreshTomato | Open port check only |
| OpenWrt | Full controls |
