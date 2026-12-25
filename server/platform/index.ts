import { linux } from './linux.ts';
import { macos } from './macos.ts';
import { windows } from './windows.ts';
import type { Platform } from './parse.ts';

export const system: Platform = process.platform === 'win32' ? windows : process.platform === 'darwin' ? macos : linux;
