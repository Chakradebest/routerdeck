# Network architecture

## Main network rule

The Sercomm main router is never flashed, configured or logged in to. RouterDeck enforces this in code:

- The first gateway it sees is stored as protected by hardware address.
- The current gateway is always refused, whatever its address.
- A device whose hardware address cannot be read is refused.

It still receives ordinary traffic: internet access, ping, DNS, and the multicast discovery message sent by a network scan.

## Lab layout

```mermaid
flowchart LR
  NET((Internet)) --- MAIN[Main router<br>untouched]
  MAIN --- HOME[Home devices]
  MAIN ---|LAN port to WAN port| LAB[Lab router]
  LAB --- TEST[Test PC and test routers]
```

- The lab router connects by its **WAN** port and keeps its own firewall and DHCP.
- The lab subnet must differ from the home subnet, for example `10.44.0.0/24`.
- Never connect a lab router's LAN port to the home network while its DHCP server is on. Two DHCP servers would disrupt the home network.
- For flashing, connect only the PC and the router, with the PC's Wi-Fi off.

## Operating modes, once a router is managed

| Mode | R8000 on OpenWrt | EA6900 v1.x, E2500 v1–v3 on FreshTomato | Notes |
|---|---|---|---|
| Router, access point, switch | Expected | Expected | |
| Guest network | Expected | Expected | Needs firewall isolation test |
| Wireless bridge, repeater | To be tested | Listed by FreshTomato | Halves throughput on one radio |
| Mesh (802.11s) | Unlikely with this driver | No | Do not plan on it |

"Expected" is not tested. Nothing is offered in the app until it has been tested on the device.
