# Testing report

24 December 2026, version 0.1.0, Windows 11, Node.js 24.13.

## Automated: 26 tests pass

Parsing of Windows output, channel analysis, stability, security findings, session and host checks, path traversal, input validation, main-router protection, backup round trip, report redaction, traffic counters, new-device baseline, and router identification against simulated devices.

## On a real network

| Check | Result |
|---|---|
| Wi-Fi scan, delay, traffic, DNS | Real values shown |
| Network scan of a /24 | 15 devices in 14 seconds |
| Inspect the main router on purpose | Refused, nothing sent |
| Inspect an address that does not answer | Refused, nothing sent |
| Ping, DNS lookup, OpenWrt release check | Working |
| Dark and light theme, 1360 px and 400 px wide | No overflow on any page |

Two faults were found this way and fixed: the home's own access points were counted as interference, and the first scan announced every existing device as new.

## Not tested

- Any physical project router. Identification of a real Netgear, Linksys or PIX-LINK device is unproven.
- Any firmware.
- Windows in another language. The Wi-Fi scan reads English output and reports an error otherwise.
- UPnP detection against a router known to have UPnP on.
- Continuous running for more than a few minutes.
