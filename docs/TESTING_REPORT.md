# Testing report

25 December 2026, version 1.0.0.

## On three systems

Every push runs all tests on Windows, macOS and Linux, and starts the real app there. It must read the computer's network and show a page. The release also starts the packaged app from each installer.

| | Windows | macOS | Linux |
|---|---|---|---|
| 57 unit and integration tests | Pass | Pass | Pass |
| App starts and reads the network | Pass | Pass | Pass |
| Installed and used by hand | Yes, on Windows 11 | No | No |
| Wi-Fi scan with a real Wi-Fi card | Yes | No, parsing tested only | No, parsing tested only |

## Live, against a virtual OpenWrt 25.12.7 router

21 checks pass on the 1.0.0 code (`test/router.live.test.ts`). The router was a real OpenWrt system in an emulator, with the same add-ons as the R8000 image and three simulated Wi-Fi radios, one of them acting as the home Wi-Fi.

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

Signing in, filtering and one-step Wi-Fi were also clicked through in the new interface.

## Physical routers

| Device | Result |
|---|---|
| Device check on the home network | 17 devices in 4 seconds, nothing critical open |
| Netgear R8000, installation | OpenWrt 25.12.7 installed over the cable from the app. The router needed switching off and on once afterwards |
| Netgear R8000, extender mode | Joined the home 5 GHz network at -30 dBm and got an address. The owner confirmed its own Wi-Fi is on air |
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

- Changing settings on a physical E2500. Its public description was read from a real one. The controls of 1.5.0 were tested against a simulated one that follows Cisco's published HNAP Device Kit.
- Automatic installation on any physical router except one R8000. The other 19 models are on the tested list of the installation tool's author. The transfer itself is tested with a simulated router.
- Guided installation on physical routers.
- Changing settings on a physical Linksys router. The controls of 1.3.0 were tested against a simulated one that follows the formats in Linksys's own published app, including lost connections and refused changes.

- The 331 devices added in 1.2.0, as physical devices. Checked were that each is found by name, has the right type, and gets steps that fit.
- The makers' own setup pages and apps. Menu names can differ.
- How well the R8000's own radios work in each mode and with WPA3.
- Real speed as a repeater or extender, and devices behind an extender.

- Identification of a real Linksys or PIX-LINK device.
- Real Wi-Fi radios, and clients joining the guest network.
- Traffic through a real VPN. Only the interface was checked.
- Guest isolation with real devices.
- Runs longer than about three hours, and sleep and wake.
- Windows in another language.
