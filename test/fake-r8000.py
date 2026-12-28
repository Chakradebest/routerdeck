#!/usr/bin/env python3
"""A pretend R8000 in recovery mode, on one end of a virtual cable. It speaks NMRP, Netgear's recovery
protocol, takes the firmware by TFTP, and keeps what it received. Usage: fake-r8000.py PORT MAC FILE [silent|cut]"""
import socket, struct, subprocess, sys, time

port, mac, out = sys.argv[1:4]
way = sys.argv[4] if len(sys.argv) > 4 else ""
own = bytes.fromhex(mac.replace(":", ""))
raw = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(0x0912)); raw.bind((port, 0)); raw.settimeout(60)
ADVERTISE, CONF_REQ, CONF_ACK, CLOSE_REQ, CLOSE_ACK, KEEP_REQ, KEEP_ACK, UPLOAD = 1, 2, 3, 4, 5, 6, 7, 16


def send(to, code):
    raw.send((to + own + b"\x09\x12" + struct.pack(">HBBH", 0, code, 0, 6)).ljust(60, b"\0"))


def receive(*codes):
    end = time.time() + 60
    while time.time() < end:
        frame = raw.recv(2000)
        if frame[6:12] != own and frame[16] in codes:
            return frame
    raise SystemExit("no answer")


hello = receive(ADVERTISE)
assert hello[:6] == own, "the tool must speak to this address only, not to everyone"
if way == "silent":
    time.sleep(90)
    raise SystemExit
peer = hello[6:12]
send(peer, CONF_REQ)
answer = receive(CONF_ACK)
at, options = 20, {}
while at + 4 <= 14 + struct.unpack(">H", answer[18:20])[0]:
    kind, length = struct.unpack(">HH", answer[at:at + 4])
    if length < 4:
        break
    options[kind] = answer[at + 4:at + length]
    at += length
address = socket.inet_ntoa(options[2][:4])
subprocess.run(["ip", "addr", "add", address + "/24", "dev", port], check=True)
print("configured", address, flush=True)
tftp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); tftp.bind((address, 69)); tftp.settimeout(30)
send(peer, UPLOAD)
request, client = tftp.recvfrom(2000)
assert request[:2] == b"\0\2", "expected a write request"
fields = request[2:].split(b"\0")
wanted = {fields[i].lower(): fields[i + 1] for i in range(2, len(fields) - 1, 2)}
size = int(wanted.get(b"blksize", 512))
data = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); data.bind((address, 0)); data.settimeout(30)
data.sendto(b"\0\6blksize\0" + str(size).encode() + b"\0" if b"blksize" in wanted else b"\0\4\0\0", client)
whole, block = b"", 1
while True:
    packet, client = data.recvfrom(size + 100)
    number = struct.unpack(">H", packet[2:4])[0]
    if number == block & 0xFFFF:
        whole += packet[4:]
        block += 1
    data.sendto(b"\0\4" + packet[2:4], client)
    if way == "cut" and len(whole) > 200_000:
        raise SystemExit("the power went off")
    if len(packet) - 4 < size:
        break
open(out, "wb").write(whole)
print("received", len(whole), flush=True)
for _ in range(3):
    send(peer, KEEP_REQ); receive(KEEP_ACK); time.sleep(0.3)
send(peer, CLOSE_REQ); receive(CLOSE_ACK)
print("closed", flush=True)
