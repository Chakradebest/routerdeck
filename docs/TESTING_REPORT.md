# Testing report

24 December 2026, version 0.4.0, Windows 11, Node.js 24.13.

## Automated

46 unit and integration tests pass, one of them only when the real firmware files are present: parsing, analysis, safety rules, session checks, change plans, firewall review, WireGuard files, backups, reports, and telling the main network apart from a spare router.

## Live, against a virtual OpenWrt 25.12.7 router

21 checks pass (`test/router.live.test.ts`). The router was a real OpenWrt system in an emulator, with the same add-ons as the R8000 image and three simulated Wi-Fi radios, one of them acting as the home Wi-Fi.

| Check | Result |
|---|---|
| Sign-in refused without confirmation, with a wrong password, under the wrong model name, and for the main router | Pass |
| Changed certificate | Refused before anything is sent |
| Ad blocking | `doubleclick.net` answered with `0.0.0.0`, normal sites unaffected |
| Change not confirmed, or declined | Router restored itself |
| Change that cuts the PC off | Router restored itself |
| Undone change returning later | Does not happen |
| Settings changed elsewhere after the preview | Change stopped |
| All five Wi-Fi security types | On air each time |
| Filter switches | Gambling and ad hosts blocked when on, reachable when off, also after an undo. Allowed and own blocked sites work |
| Address shield | Lists loaded |
| Router password | Changed, old one refused |
| Repeater and extender | Joined the simulated Wi-Fi and got an address. Wrong password reported. Leaving restores everything, including internet |
| Wi-Fi, guest network, WireGuard | Interfaces came up, and removal left nothing behind |
| Opened firewall | Found and closed |
| Access point mode at a new address, and back | Pass |

The full flow was also clicked through in the interface.

## Physical routers

| Device | Result |
|---|---|
| Device check on the home network | 17 devices in 4 seconds, nothing critical open |
| Netgear R8000 | Identified by cable without a login as R8000, firmware V1.0.5.88_10.1.88. HTTP and HTTPS answer, Telnet and SSH do not. This PC kept its internet over Wi-Fi |

## Long runs

| Run | Result |
|---|---|
| 0.1.0, 3 hours 18 minutes | 1193 of 1194 samples, no gap over 30 seconds, no errors, memory did not grow |
| 0.2.0 with a router connected, 25 minutes | Connections steady at about 253, 74 to 87 MB, no router connection left open |
| Router switched off during that run | Reported as unreachable. Monitoring continued without gaps |
| 30 days of history, simulated | State in 2 ms, all charts in 0.34 s, 36 MB file |

## Faults found by this testing and fixed

- A rolled-back change stayed as a draft and would have been sent again with the next one.
- "Undone" was reported without proof.
- Every encrypted call left a connection open.
- Wi-Fi stayed off when radios had different country codes.
- The home's own access points were counted as interference.

- Three filter lists were stored under the wrong name, so they looked on but blocked nothing.
- Filter changes were lost while the router was still loading lists.
- Leaving repeater mode left the router without internet.

## Not tested

- **Installing firmware on the real R8000.** The files were downloaded and verified on this PC, and every refusal is tested, but the installation itself has never been run. The script was only checked for syntax.
- How well the R8000's own radios work in each mode and with WPA3.
- Real speed as a repeater or extender, and devices behind an extender.

- Identification of a real Linksys or PIX-LINK device.
- Controls on any physical router. The R8000 still runs Netgear firmware.
- Real Wi-Fi radios, and clients joining the guest network.
- Traffic through a real VPN. Only the interface was checked.
- Guest isolation with real devices.
- Runs longer than about three hours, and sleep and wake.
- Windows in another language.
