import { ddClient, errorMessage } from './docker';

/**
 * Reads and writes files on the user's machine through the `composefile` host binary that ships with the
 * extension (see metadata.json and backend/cmd/composefile). Paths and content are passed as unpadded
 * base64url, so no argument needs shell quoting.
 */

/** Bytes per `write` call: about 16K characters once encoded, well under the Windows command line limit. */
const CHUNK_BYTES = 12 * 1024;

const binary = () => (ddClient.host.platform === 'win32' ? 'composefile.exe' : 'composefile');

function base64url(bytes: Uint8Array): string {
  let binaryText = '';
  for (const b of bytes) binaryText += String.fromCharCode(b);
  return btoa(binaryText).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const encodeText = (text: string) => base64url(new TextEncoder().encode(text));

async function exec(args: string[]): Promise<string> {
  const result = (await ddClient.extension.host!.cli.exec(binary(), args)) as {
    stdout: string;
    stderr: string;
    code?: number;
  };
  // Depending on the Docker Desktop version a failing command rejects or resolves with its exit code.
  if (result.code) throw { stderr: result.stderr || `composefile exited with code ${result.code}` };
  return result.stdout;
}

export interface HostFile {
  content: string;
  /** Hash of the content as read; `writeHostFile` refuses to overwrite the file if it no longer matches. */
  sha256: string;
}

export async function readHostFile(path: string): Promise<HostFile> {
  return JSON.parse(await exec(['read', encodeText(path)])) as HostFile;
}

/**
 * Replaces the file with `content`, but only if it still has the content it had when read (`expectedSha256`):
 * otherwise rejects with "the compose file was changed on disk…". The previous version is kept as `<path>.bak`.
 */
export async function writeHostFile(path: string, content: string, expectedSha256: string): Promise<void> {
  const p = encodeText(path);
  const tmpId = Math.random().toString(36).slice(2, 12).replace(/[^a-z0-9]/g, '') || 'tmp';
  const bytes = new TextEncoder().encode(content);
  try {
    for (let i = 0; i < bytes.length || i === 0; i += CHUNK_BYTES) {
      await exec(['write', p, tmpId, base64url(bytes.subarray(i, i + CHUNK_BYTES))]);
    }
    await exec(['commit', p, tmpId, expectedSha256]);
  } catch (err) {
    await exec(['abort', p, tmpId]).catch(() => undefined);
    throw err;
  }
}

/** Whether `err` is `writeHostFile` refusing because the file changed on disk since it was read. */
export const isChangedOnDiskError = (err: unknown) => /changed on disk/i.test(errorMessage(err));
