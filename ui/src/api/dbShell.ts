import { ddClient } from './docker';

/** Single-quotes a value for the POSIX shell inside the container. */
export const sq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
};

/** Output of a script that exited non-zero. */
export interface ScriptError {
  stderr: string;
  stdout: string;
}

/**
 * Runs a POSIX shell script inside the container and returns its stdout.
 *
 * Docker Desktop splits `cli.exec` arguments itself, so a script with quotes or newlines can't be
 * passed as an argument. It travels base64-encoded (letters, digits, `+/=` only) and is decoded and
 * run by `sh` inside the container. Rejects with `{stderr, stdout}` (which `errorMessage` reads) if
 * the script fails.
 */
export async function execScript(containerId: string, script: string): Promise<string> {
  let result: { stdout: string; stderr: string; code?: number };
  try {
    result = await ddClient.docker.cli.exec('exec', [containerId, 'sh', '-c', `"echo ${b64(script)} | base64 -d | sh"`]);
  } catch (err) {
    const e = (err ?? {}) as Partial<ScriptError> & { code?: number };
    throw { stderr: e.stderr || e.stdout || `Command failed (exit code ${e.code ?? '?'})`, stdout: e.stdout ?? '' };
  }
  if (result.code) {
    throw { stderr: result.stderr || result.stdout || `Command failed (exit code ${result.code})`, stdout: result.stdout };
  }
  return result.stdout;
}
