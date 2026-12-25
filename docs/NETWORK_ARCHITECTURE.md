# Network architecture

## Main network rule

The Sercomm main router is never flashed, configured or logged in to. RouterDeck enforces this in code:

- The first gateway it sees is stored as protected by hardware address. Neighbouring addresses of the same router are covered too.
- The main network is recognised by that router, so a spare router on the cable is never mistaken for it.
- Any other gateway is refused unless it is marked as a spare router.
- A device whose hardware address is unknown, or an address used by two devices, is refused.
- A paired router is tied to its hardware address and certificate.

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

## Operating modes

| Mode | Status |
|---|---|
| Router, access point, switch | Built, tested on a virtual OpenWrt router |
| Guest network | Built and tested the same way. Guests are kept from the spare router's own network, but not from a main network upstream of it |
| Repeater | Built and tested the same way, joining a simulated Wi-Fi. Own network behind the joined one |
| Extender | Built and tested the same way. Experimental: uses relayd, IPv4 only, slower |
| Mesh | Not planned with these radios |
