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
  const { code, stdout, stderr } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', wrapped]);
  if (code !== 0) throw new Error(`PowerShell query failed: ${stderr.trim().split('\n')[0]}`);
  return JSON.parse(stdout) as T;
}
