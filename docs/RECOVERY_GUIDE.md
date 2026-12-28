# Recovery guide

Do not flash a router until its row here is complete and you have the tools in hand.

| Device | Known recovery | Ready? |
|---|---|---|
| R8000 | nmrpflash over Ethernet with a Netgear `.chk` image. Second option: CFE TFTP with a serial adapter | Files verified and prepared by the app. Needs Npcap on the PC. Not rehearsed on the real router |
| EA6900 v1.x | Second firmware slot after three failed boots, Linksys TFTP | Needs revision. NVRAM bug unresolved |
| E2500 v4 | U-Boot TFTP with 3.3 V serial | Needs adapter and opened case |
| E2500 v1–v3, E900 | OpenWrt lists it as unknown | Not ready |
| PIX-LINK | Unknown | Not ready |

## R8000: back to Netgear's firmware

1. Open **Install firmware** and choose **Netgear's own firmware**.
2. Type the confirmation, press Install and approve the Windows prompt, or type your password on Linux.
3. Switch the router off, press Enter in the window, and switch it on when it says it is waiting.
4. No response? Repeat while holding Reset for the first 10 seconds.

This works while the bootloader is intact, even if the firmware is broken. RouterDeck never writes to the bootloader itself.

## Before any flash

1. Photograph the label and record revision and firmware in RouterDeck.
2. Export the settings and store them in the backup vault.
3. Download the stock image for that exact revision and check it.
4. Download the new image and compare its SHA-256 with the official list.
5. Test that the recovery tool detects the router, without writing anything.
6. Use a wired connection and stable power.

## Risks

| Risk | Likelihood | Effect | Response |
|---|---|---|---|
| Image for the wrong revision | Medium | Router unusable | Label check comes first |
| Wrong power adapter | Medium for the R8000 | Permanent damage | Read both labels |
| Lab DHCP reaches the home network | Medium | Home outage | WAN port only, separate subnet |
| Power loss while writing | Low | Router unusable | Recovery method rehearsed first |
| Replacing a bootloader | Not planned | Permanent damage | Excluded |
| Weak 5 GHz on OpenWrt | Medium | Lower speed | Measure, then fall back to FreshTomato |
| Old kernel exposed | Certain on FreshTomato | Compromise | Keep behind another firewall |

## RouterDeck itself

- **It will not start:** read `data\error.log`.
- **Damaged database:** stop the app and move `routerdeck.sqlite*` out of the data folder. A new one is created. Stored backups are inside the old file, so keep it.
- **Locked out:** stop the app, delete `data\access-token` and start it from the shortcut.
