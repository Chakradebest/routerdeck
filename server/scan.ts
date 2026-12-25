import { portOpen } from './inspect.ts';

export interface Door { port: number; name: string; risk: 'critical' | 'warning' | 'info'; why: string }
/** Services that are risky or surprising on a home network. */
export const DOORS: Door[] = [
  { port: 23, name: 'Telnet', risk: 'critical', why: 'Sends passwords unencrypted, and is how many botnets get in. Turn it off or replace the device.' },
  { port: 5555, name: 'Android debugging', risk: 'critical', why: 'Gives full control over the device. Turn off "ADB debugging" or "Developer options".' },
  { port: 21, name: 'FTP', risk: 'warning', why: 'Sends passwords and files unencrypted. Turn it off if you do not use it.' },
  { port: 445, name: 'Windows file sharing', risk: 'info', why: 'Normal for PCs and storage devices. Make sure it asks for a password.' },
  { port: 3389, name: 'Remote Desktop', risk: 'warning', why: 'Lets others control the PC. Turn it off if you do not use it.' },
  { port: 5900, name: 'VNC screen sharing', risk: 'warning', why: 'Often weakly protected. Turn it off if you do not use it.' },
  { port: 554, name: 'Camera stream', risk: 'info', why: 'Normal for security cameras. Make sure the default password is changed.' },
  { port: 1883, name: 'Smart home messages (MQTT)', risk: 'warning', why: 'Often has no password. Check the settings of your smart home hub.' },
  { port: 9100, name: 'Printer', risk: 'info', why: 'Normal for network printers.' },
  { port: 80, name: 'Web page', risk: 'info', why: 'The device has its own settings page. Make sure its default password is changed.' },
  { port: 8080, name: 'Web page on 8080', risk: 'info', why: 'The device has a settings or service page.' },
];
export interface ScanResult { at: number; devices: { mac: string; ip: string; doors: number[] }[]; skipped: number }

/** Checks a short list of known services with plain connection attempts. Nothing is sent and no login is tried. */
export async function scanDoors(targets: { mac: string; ip: string }[], onProgress: (done: number) => void, open = portOpen): Promise<ScanResult['devices']> {
  const queue = [...targets], out: ScanResult['devices'] = [];
  let done = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const { mac, ip } = t;
      const hits = await Promise.all(DOORS.map(async (d) => ((await open(ip, d.port, 1200)) ? d.port : 0)));
      out.push({ mac, ip, doors: hits.filter((h) => h > 0) }); onProgress(++done);
    }
  }));
  return out.sort((a, b) => a.ip.localeCompare(b.ip, undefined, { numeric: true }));
}
