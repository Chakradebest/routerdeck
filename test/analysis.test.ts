import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInterfaces, parseNetworks } from '../server/analysis/netsh.ts';
import { analyseBand, overlap, ownNetworks } from '../server/analysis/channels.ts';
import { summarise } from '../server/analysis/stability.ts';
import { securityFindings } from '../server/analysis/security.ts';
import { parsePing, subnetHosts } from '../server/collect.ts';
import { parseGeneric, parseJnap, parseNetgear } from '../server/inspect.ts';
import { MODELS } from '../server/compat.ts';
import { modelInfo } from '../server/catalog.ts';
import type { AccessPoint } from '../server/types.ts';

const INTERFACES = `
There is 1 interface on the system:

    Name                   : Wi-Fi
    Description            : Example Adapter
    State                  : connected
    SSID                   : Home: Upstairs
    AP BSSID               : 02:00:00:AA:BB:01
    Band                   : 5 GHz
    Channel                : 149
    Radio type             : 802.11ac
    Authentication         : WPA2-Personal
    Receive rate (Mbps)    : 866.7
    Signal                 : 94%
    Rssi                   : -39
`;
const NETWORKS = `
SSID 1 : Neighbour
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : 02:00:00:00:00:01
         Signal             : 60%
         Radio type         : 802.11n
         Band               : 2.4 GHz
         Channel            : 6
    BSSID 2                 : 02:00:00:00:00:02
         Signal             : 30%
         Channel            : 36
SSID 2 :
    Authentication          : Open
    Encryption              : None
    BSSID 1                 : 02:00:00:00:00:03
         Signal             : 10%
         Channel            : 1
`;
const ap = (o: Partial<AccessPoint>): AccessPoint => ({ ssid: 'x', bssid: '02:00:00:00:00:09', authentication: 'WPA2-Personal', encryption: 'CCMP', signalPct: 50, radio: '', band: '2.4 GHz', channel: 1, ...o });

test('parses the connected interface, including colons in the network name', () => {
  const [w] = parseInterfaces(INTERFACES);
  assert.equal(w!.ssid, 'Home: Upstairs');
  assert.equal(w!.bssid, '02:00:00:aa:bb:01');
  assert.equal(w!.channel, 149);
  assert.equal(w!.rssi, -39);
});

test('parses every access point, hidden names and missing band lines', () => {
  const aps = parseNetworks(NETWORKS);
  assert.equal(aps.length, 3);
  assert.deepEqual(aps.map((a) => a.band), ['2.4 GHz', '5 GHz', '2.4 GHz']);
  assert.equal(aps[2]!.ssid, '');
  assert.equal(aps[2]!.authentication, 'Open');
});

test('unreadable output yields nothing instead of invented data', () => {
  assert.deepEqual(parseNetworks('Er is een fout opgetreden.'), []);
  assert.deepEqual(parseInterfaces(''), []);
});

test('2.4 GHz channels five apart do not overlap', () => {
  assert.equal(overlap('2.4 GHz', 1, 6), 0);
  assert.ok(overlap('2.4 GHz', 1, 3) > 0);
  assert.equal(overlap('5 GHz', 36, 149), 0);
});

test('recommends a clearly quieter channel and ignores your own network', () => {
  const own = { name: 'w', state: 'connected', ssid: 'mine', band: '2.4 GHz', channel: 1 };
  const r = analyseBand('2.4 GHz', [ap({ signalPct: 90 }), ap({ channel: 6, signalPct: 80 }), ap({ ssid: 'mine', channel: 11, signalPct: 100 })], own);
  assert.equal(r.best, 11);
  assert.equal(r.actionable, true);
});

test('the router\'s other radios and their repeaters count as your own, neighbours do not', () => {
  const aps = [ap({ ssid: 'home-2g', bssid: '02:aa:00:00:00:13', channel: 7, signalPct: 90 }), ap({ ssid: 'guest', bssid: '00:aa:00:00:00:14', channel: 7 }),
    ap({ ssid: 'home-2g', bssid: '02:bb:00:00:00:01', channel: 3 }), ap({ ssid: 'neighbour', bssid: '02:aa:00:00:77:13', channel: 6, signalPct: 60 })];
  const own = ownNetworks(aps, undefined, '02:aa:00:00:00:12');
  assert.deepEqual([...own].sort(), ['guest', 'home-2g']);
  const r = analyseBand('2.4 GHz', aps, undefined, own);
  assert.equal(r.current, 7);
  assert.deepEqual(r.ownChannels, [3, 7]);
  assert.deepEqual(r.interferers.map((i) => i.ssid), ['neighbour']);
});

test('does not recommend change for its own sake', () => {
  const own = { name: 'w', state: 'connected', ssid: 'mine', band: '5 GHz', channel: 149 };
  const r = analyseBand('5 GHz', [ap({ band: '5 GHz', channel: 36, signalPct: 20 })], own);
  assert.equal(r.actionable, false);
  assert.match(r.recommendation, /Stay on channel 149/);
});

test('never recommends a DFS channel', () => {
  const aps = [36, 149].map((channel) => ap({ band: '5 GHz', channel, signalPct: 95 }));
  const r = analyseBand('5 GHz', aps, { name: 'w', state: 'connected', ssid: 'mine', band: '5 GHz', channel: 149 });
  assert.ok([36, 149].includes(r.best!));
});

test('stability counts loss, and refuses a verdict on too little data', () => {
  assert.equal(summarise('t', [{ ms: 1 }]).verdict, 'no data');
  const s = summarise('t', [...Array(9).fill({ ms: 10 }), { ms: null }]);
  assert.equal(s.lossPct, 10);
  assert.equal(s.verdict, 'poor');
  assert.equal(summarise('t', Array(10).fill({ ms: null })).avgMs, undefined);
});

test('ping output: replies, sub-millisecond, unreachable and timeout', () => {
  assert.equal(parsePing('Reply from 192.0.2.1: bytes=32 time=12ms TTL=57'), 12);
  assert.equal(parsePing('Reply from 192.0.2.1: bytes=32 time<1ms TTL=64'), 1);
  assert.equal(parsePing('Reply from 192.0.2.9: Destination host unreachable.'), null);
  assert.equal(parsePing('Request timed out.'), null);
});

test('subnet expansion stays inside the subnet and refuses large networks', () => {
  const h = subnetHosts('192.168.1.77', 24);
  assert.equal(h.length, 254);
  assert.equal(h[0], '192.168.1.1');
  assert.equal(h.at(-1), '192.168.1.254');
  assert.deepEqual(subnetHosts('192.168.1.130', 30), ['192.168.1.129', '192.168.1.130']);
  assert.deepEqual(subnetHosts('10.0.0.1', 16), []);
});

test('security findings reflect the evidence', () => {
  const wifi = { name: 'w', state: 'connected', ssid: 'mine', authentication: 'WPA2-Personal' };
  const ids = (sev: string, f: ReturnType<typeof securityFindings>) => f.filter((x) => x.severity === sev).map((x) => x.id);
  assert.deepEqual(ids('critical', securityFindings({ wifi: { ...wifi, authentication: 'Open' }, aps: [] })), ['wifi-auth']);
  assert.deepEqual(ids('critical', securityFindings({ wifi, aps: [ap({ ssid: 'mine', authentication: 'Open' })] })), ['ssid-weaker-twin']);
  assert.deepEqual(ids('critical', securityFindings({ wifi: { ...wifi, authentication: 'WPA3-Personal' }, aps: [ap({ ssid: 'mine' })] })), []);
  assert.deepEqual(securityFindings({ aps: [] }), []);
});

test('device replies are parsed, and unknown replies are not guessed', () => {
  assert.deepEqual(parseNetgear('Firmware=V1.0.4.84\nRegionTag=X\nModel=R8000\n'), { model: 'R8000', firmware: 'V1.0.4.84', method: 'Netgear currentsetting.htm' });
  assert.equal(parseJnap('{"result":"OK","output":{"modelNumber":"EA6900","hardwareVersion":"1","firmwareVersion":"1.1.42"}}')?.revision, '1');
  assert.equal(parseJnap('<html>'), undefined);
  assert.equal(parseNetgear('<html>login</html>'), undefined);
  assert.equal(parseGeneric('Welcome to your router'), undefined);
});

test('no revision means no firmware recommendation, for every model', () => {
  for (const m of MODELS) {
    assert.equal(modelInfo(m.id)!.verdict('').status, 'unknown');
    assert.match(modelInfo(m.id)!.verdict('').firmware, /Depends/);
    for (const [rev, v] of Object.entries(m.revisions)) assert.ok(v.sources.length > 0, `${m.id} ${rev} has no source`);
  }
  assert.equal(modelInfo('ea6900')!.verdict('constructor').status, 'unknown');
  assert.notEqual(modelInfo('e2500')!.verdict('v3').status, modelInfo('e2500')!.verdict('v4').status);
});
