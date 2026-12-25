import { execFile } from 'node:child_process';

/** Runs a program with an argument array. No shell is involved, so arguments cannot be interpreted as commands. */
export function run(file: string, args: string[], timeoutMs = 20_000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') {
        reject(new Error(error.killed ? `${file} timed out after ${timeoutMs} ms` : `${file} could not run: ${error.message}`));
        return;
      }
      resolve({ code: error ? Number(error.code) : 0, stdout, stderr });
    });
  });
}

/** Runs a fixed PowerShell script and parses its JSON output. Never pass user input into `script`. */
export async function powershellJson<T>(script: string): Promise<T> {
  const wrapped = `$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8;${script}`;
  // A query can fail for a moment while Windows is changing an adapter, so it gets a second and third try.
  for (let tries = 1; ; tries++) {
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', wrapped]).catch((e: Error) => ({ code: 1, stdout: '', stderr: e.message }));
    if (r.code === 0) try { return JSON.parse(r.stdout) as T; } catch { r.stderr = 'unreadable answer'; }
    if (tries === 3) throw new Error(`Windows did not answer a network question (${r.stderr.trim().split('\n')[0] || `code ${r.code}`}).`);
    await new Promise((x) => setTimeout(x, 700));
  }
}
