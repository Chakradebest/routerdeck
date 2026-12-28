export type Severity = 'critical' | 'warning' | 'info' | 'good';

export interface WifiInterface {
  name: string; state: string; ssid?: string; bssid?: string; band?: string; channel?: number;
  radio?: string; authentication?: string; rxMbps?: number; txMbps?: number; signalPct?: number; rssi?: number;
}
export interface AccessPoint {
  ssid: string; bssid: string; authentication: string; encryption: string;
  signalPct: number; radio: string; band: string; channel: number;
}
export interface ChannelScore { channel: number; load: number; networks: number; dfs: boolean }
export interface BandAnalysis {
  band: string; scores: ChannelScore[]; current?: number; best?: number; ownChannels: number[];
  recommendation: string; actionable: boolean; interferers: { ssid: string; channel: number; signalPct: number }[];
}
export interface NetworkInfo {
  interfaceAlias: string; interfaceDescription: string; ipv4: string; prefix: number;
  gateway: string; gatewayMac?: string; dns: string[]; category: string;
  firewall: { name: string; enabled: boolean }[];
}
export interface WiredPort { name: string; description: string; connected: boolean; address: string; gateway: string; metric: number; neighbours: { ip: string; mac: string }[] }
export interface LanDevice {
  mac: string; ip: string; name?: string; label?: string; firstSeen: number; lastSeen: number;
  online: boolean; randomised: boolean; role: 'gateway' | 'this-pc' | 'device'; protected: boolean;
}
export interface Finding {
  id: string; severity: Severity; title: string; evidence: string; advice?: string; reference?: string;
}
export interface DnsReport {
  servers: { server: string; ms?: number; error?: string }[];
  blocksAds?: boolean; hijacksMissing?: boolean; checkedAt: number; blockedHosts: string[]; testedHosts: string[];
}
export interface Stability {
  target: string; sent: number; lossPct: number; avgMs?: number; p95Ms?: number; jitterMs?: number;
  verdict: 'excellent' | 'good' | 'unstable' | 'poor' | 'no data';
}
export interface FleetDevice {
  id: string; model: string; name: string; revision: string; ip: string; notes: string; spare: boolean; ready: boolean; mac?: string; fingerprint?: string;
  detected?: { model?: string; revision?: string; firmware?: string; method: string; at: number; ports?: Record<string, boolean>; mismatch?: boolean };
}
export interface Verdict {
  status: 'supported' | 'experimental' | 'eol' | 'vendor-only' | 'unsupported' | 'unknown';
  summary: string; firmware: string; wifi: string; recovery: string; sources: string[];
}
