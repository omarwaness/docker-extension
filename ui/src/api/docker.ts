import { createDockerDesktopClient } from '@docker/extension-api-client';
import type {
  ContainerAction,
  ImageSummary,
  HubSearchResult,
  ContainerInfo,
  ContainerInspect,
  ContainerStats,
  ProjectAction,
} from '../model/types';
import { quote } from '../model/projects';
import { recreateBody, type EnvVar } from '../model/recreate';
import { createBody, type RunSpec } from '../model/runSpec';

// Relies on Docker Desktop being the host application; it won't work in a plain browser.
export const ddClient = createDockerDesktopClient();

export async function listContainers(): Promise<ContainerInfo[]> {
  return (await ddClient.docker.listContainers({ all: true })) as ContainerInfo[];
}

export async function containerAction(id: string, action: ContainerAction): Promise<void> {
  if (action === 'delete') {
    await ddClient.docker.cli.exec('rm', ['-f', id]);
  } else {
    await ddClient.docker.cli.exec(action, [id]);
  }
}

const ERROR_TAIL_LINES = 10;

/** `-f <file>` args. Forward slashes work for Compose on Windows and can't be mistaken for escapes. */
const fileArgs = (configFiles: string[]) => configFiles.flatMap((f) => ['-f', quote(f.replace(/\\/g, '/'))]);

/**
 * Runs `docker <command> <args>` on the host, calling `onLine` with each line it prints.
 * Resolves with everything it printed on stdout. Rejects with the last lines of output (as `stderr`,
 * so `errorMessage` reads it) if the command fails.
 */
function runDocker(command: string, args: string[], onLine?: (line: string) => void): Promise<string> {
  const tail: string[] = [];
  const stdout: string[] = [];
  return new Promise((resolve, reject) => {
    ddClient.docker.cli.exec(command, args, {
      stream: {
        onOutput: (data: { stdout?: string; stderr?: string }) => {
          if (data.stdout !== undefined) stdout.push(data.stdout);
          const line = (data.stderr ?? data.stdout ?? '').trim();
          if (!line) return;
          tail.push(line);
          if (tail.length > ERROR_TAIL_LINES) tail.shift();
          onLine?.(line);
        },
        onError: (err: unknown) => reject(err),
        onClose: (exitCode: number) =>
          exitCode === 0
            ? resolve(stdout.join('\n'))
            : reject({ stderr: tail.join('\n') || `docker ${command} exited with code ${exitCode}` }),
        splitOutputLines: true,
      },
    });
  });
}

/** Runs `docker compose <args>` on the host; see `runDocker`. */
const runCompose = async (args: string[], onLine?: (line: string) => void): Promise<void> => {
  await runDocker('compose', ['--ansi', 'never', ...args], onLine);
};

export interface ComposeActionOptions {
  /** Needed by `up` and `recreate`. Compose finds the containers for the other actions by their labels. */
  configFiles?: string[];
  /** `delete` only: also remove the project's volumes. */
  removeVolumes?: boolean;
  onProgress?: (line: string) => void;
}

/** Runs a project action through `docker compose -p <name>` on the host. */
export async function composeAction(
  name: string,
  action: ProjectAction,
  { configFiles = [], removeVolumes = false, onProgress }: ComposeActionOptions = {},
): Promise<void> {
  const project = ['-p', name];
  switch (action) {
    case 'up':
      return runCompose([...project, ...fileArgs(configFiles), 'up', '-d'], onProgress);
    case 'recreate':
      // Services built from a Dockerfile have no image to pull.
      await runCompose([...project, ...fileArgs(configFiles), 'pull', '--ignore-buildable'], onProgress);
      return runCompose([...project, ...fileArgs(configFiles), 'up', '-d'], onProgress);
    case 'delete':
      return runCompose([...project, 'down', ...(removeVolumes ? ['-v'] : [])], onProgress);
    default:
      return runCompose([...project, action], onProgress);
  }
}

/** The project name Compose would use for these files. Fails if the files aren't valid. */
export async function composeProjectNameOf(configFiles: string[]): Promise<string> {
  const result = await ddClient.docker.cli.exec('compose', [...fileArgs(configFiles), 'config', '--format', 'json']);
  return (result.parseJsonObject() as { name: string }).name;
}

/** The fully resolved compose file (variables filled in, defaults added), as YAML. */
export async function composeConfigYaml(name: string, configFiles: string[]): Promise<string> {
  const result = await ddClient.docker.cli.exec('compose', ['-p', name, ...fileArgs(configFiles), 'config']);
  return result.stdout;
}

/**
 * Follows the logs of every service in a project (starting with the last `tail` lines per service),
 * calling `onLine` per line. Each line starts with the service's prefix, e.g. `web-1  | `.
 * Returns a function that stops following.
 */
export function streamProjectLogs(
  name: string,
  onLine: (text: string, stderr: boolean) => void,
  onClose: () => void,
  tail = 200,
): () => void {
  const process = ddClient.docker.cli.exec(
    'compose',
    ['--ansi', 'never', '-p', name, 'logs', '-f', '--no-color', '--tail', String(tail)],
    {
      stream: {
        onOutput: (data: { stdout?: string; stderr?: string }) => {
          if (data.stdout !== undefined) onLine(data.stdout, false);
          if (data.stderr !== undefined) onLine(data.stderr, true);
        },
        onError: (err: unknown) => console.error('docker compose logs error', err),
        onClose: () => onClose(),
        splitOutputLines: true,
      },
    },
  );
  return () => process.close();
}

/** Asks for one compose file with Docker Desktop's file picker. Null when cancelled. */
export async function pickComposeFile(): Promise<string | null> {
  const result = await ddClient.desktopUI.dialog.showOpenDialog({
    title: 'Add a compose project',
    properties: ['openFile'],
    filters: [
      { name: 'Compose files', extensions: ['yaml', 'yml'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
}

/** Calls `onEvent` for every container event; returns a function that stops watching. */
export function watchContainerEvents(onEvent: () => void): () => void {
  const process = ddClient.docker.cli.exec(
    'events',
    ['--filter', 'type=container', '--format', '"{{json .}}"'],
    {
      stream: {
        onOutput: () => onEvent(),
        onError: (err: unknown) => console.error('docker events error', err),
        splitOutputLines: true,
      },
    },
  );
  return () => process.close();
}

export async function inspectContainer(id: string): Promise<ContainerInspect> {
  const result = await ddClient.docker.cli.exec('inspect', [id]);
  return (result.parseJsonObject() as ContainerInspect[])[0];
}

/**
 * Follows a container's logs (starting with the last `tail` lines), calling `onLine` per line.
 * Returns a function that stops following.
 */
export function streamLogs(
  id: string,
  onLine: (text: string, stderr: boolean) => void,
  onClose: () => void,
  tail = 500,
): () => void {
  const process = ddClient.docker.cli.exec('logs', ['-f', '--tail', String(tail), id], {
    stream: {
      onOutput: (data: { stdout?: string; stderr?: string }) => {
        if (data.stdout !== undefined) onLine(data.stdout, false);
        if (data.stderr !== undefined) onLine(data.stderr, true);
      },
      onError: (err: unknown) => console.error('docker logs error', err),
      onClose: () => onClose(),
      splitOutputLines: true,
    },
  });
  return () => process.close();
}

const percent = (s: string) => parseFloat(s.replace('%', '')) || 0;

const toStats = (raw: Record<string, string>): ContainerStats => ({
  cpu: percent(raw.CPUPerc),
  memPct: percent(raw.MemPerc),
  memUsage: raw.MemUsage,
  netIO: raw.NetIO,
  blockIO: raw.BlockIO,
  pids: raw.PIDs,
});

export async function statsOnce(id: string): Promise<ContainerStats> {
  const result = await ddClient.docker.cli.exec('stats', [
    '--no-stream',
    '--format',
    '"{{json .}}"',
    id,
  ]);
  return toStats(result.parseJsonObject() as Record<string, string>);
}

/** One `docker stats --no-stream` sample for several containers at once, keyed by the full IDs passed in. */
export async function statsMany(ids: string[]): Promise<Map<string, ContainerStats>> {
  const stats = new Map<string, ContainerStats>();
  if (ids.length === 0) return stats;
  const result = await ddClient.docker.cli.exec('stats', ['--no-stream', '--format', '"{{json .}}"', ...ids]);
  for (const raw of result.parseJsonLines() as Record<string, string>[]) {
    // The ID column is the short (12 character) ID.
    const id = ids.find((full) => raw.ID && full.startsWith(raw.ID));
    if (id) stats.set(id, toStats(raw));
  }
  return stats;
}

/**
 * Disk usage of every volume on the machine, keyed by volume name, as Docker formats it (e.g. "48.35MB").
 * Docker measures each volume to answer, so this is slow; don't call it often.
 */
export async function volumeSizes(): Promise<Map<string, string>> {
  const result = await ddClient.docker.cli.exec('system', ['df', '-v', '--format', '"{{json .Volumes}}"']);
  const volumes = (result.parseJsonObject() as { Name: string; Size: string }[] | null) ?? [];
  return new Map(volumes.map((v) => [v.Name, v.Size]));
}

/** Local images that have a tag. Untagged (`<none>`) images are left out: there is no name to run them by. */
export async function listImages(): Promise<ImageSummary[]> {
  const images = (await ddClient.docker.listImages()) as { Id: string; RepoTags: string[] | null; Size: number }[];
  return images
    .flatMap((img) =>
      (img.RepoTags ?? [])
        .filter((tag) => !tag.includes('<none>'))
        .map((ref) => ({ id: img.Id, ref, size: img.Size })),
    )
    .sort((a, b) => a.ref.localeCompare(b.ref));
}

/** Searches Docker Hub with `docker search`. No login needed. */
export async function searchHub(term: string): Promise<HubSearchResult[]> {
  const result = await ddClient.docker.cli.exec('search', ['--limit', '10', '--format', '"{{json .}}"', quote(term)]);
  return (result.parseJsonLines() as Record<string, string>[]).map((r) => ({
    name: r.Name,
    description: r.Description,
    official: r.IsOfficial === 'true' || r.IsOfficial === '[OK]',
    stars: parseInt(r.StarCount, 10) || 0,
  }));
}

/** Container ports a local image declares with EXPOSE, e.g. `["5432/tcp"]`. */
export async function imageExposedPorts(ref: string): Promise<string[]> {
  const result = await ddClient.docker.cli.exec('image', [
    'inspect',
    '--format',
    '"{{json .Config.ExposedPorts}}"',
    quote(ref),
  ]);
  return Object.keys((result.parseJsonObject() as Record<string, unknown> | null) ?? {});
}

/**
 * Creates (and optionally starts) a container through the extension backend, which talks to the engine over
 * the Desktop VM's raw socket. Created any other way from an extension, Docker Desktop would label the
 * container as part of this extension: hidden from its Containers page and removed when the extension is
 * updated. A container that fails to start is removed again by the backend. Resolves with the new ID.
 */
async function createViaBackend(name: string, config: Record<string, unknown>, start: boolean): Promise<string> {
  try {
    const result = (await ddClient.extension.vm!.service!.post('/containers', { name, config, start })) as { id: string };
    return result.id;
  } catch (err) {
    throw { message: backendErrorText(err) };
  }
}

/** The backend answers errors with `{"Message": "..."}`, which Docker Desktop may hand over as text. */
function backendErrorText(err: unknown): string {
  const text = errorMessage(err);
  try {
    const parsed = JSON.parse(text) as { Message?: unknown };
    if (typeof parsed?.Message === 'string') return parsed.Message;
  } catch {
    // Not JSON: use the text as it is.
  }
  return text;
}

const isWindows = () => ddClient.host.platform === 'win32';

/**
 * Pulls the image unless `pull` is false, then creates and starts the container through the backend.
 * Calls `onProgress` with each line of pull output. Resolves with the new container's ID.
 */
export async function runContainer(
  spec: RunSpec,
  { pull, onProgress }: { pull: boolean; onProgress?: (line: string) => void },
): Promise<string> {
  if (pull) await runDocker('pull', [quote(spec.image.trim())], onProgress);
  onProgress?.('Starting container…');
  return createViaBackend(spec.name.trim(), createBody(spec, isWindows()), true);
}

/** The environment an image sets by itself (`KEY=value` entries). */
async function imageEnv(imageId: string): Promise<string[]> {
  const result = await ddClient.docker.cli.exec('image', ['inspect', '--format', '"{{json .Config.Env}}"', imageId]);
  return (result.parseJsonObject() as string[] | null) ?? [];
}

/**
 * Replaces a container with a copy that has environment `env` (Docker can't change it in place). The old
 * container is stopped and renamed out of the way, the copy is created under its name with the same mounts
 * and settings (see `recreateBody`) and started if the old one was running, and only then is the old one
 * removed. If any step fails, the copy is removed and the old container restored and restarted.
 * Resolves with the new container's ID.
 */
export async function recreateContainer(
  inspect: ContainerInspect,
  env: EnvVar[],
  onProgress?: (step: string) => void,
): Promise<string> {
  const exec = (cmd: string, args: string[]) => ddClient.docker.cli.exec(cmd, args);
  const id = inspect.Id;
  const name = inspect.Name.replace(/^\//, '');
  const wasRunning = inspect.State.Status === 'running';
  const body = recreateBody(inspect, env, await imageEnv(inspect.Image));

  if (wasRunning) {
    onProgress?.('Stopping the container…');
    await exec('stop', [id]);
  }
  await exec('rename', [id, quote(`${name}-replaced-${Date.now()}`)]);
  let newId: string;
  try {
    onProgress?.(wasRunning ? 'Creating and starting the new container…' : 'Creating the new container…');
    // The backend removes the copy itself if it can't start it.
    newId = await createViaBackend(name, body, wasRunning);
  } catch (err) {
    onProgress?.('Failed; restoring the old container…');
    await exec('rename', [id, quote(name)]).catch(() => undefined);
    if (wasRunning) await exec('start', [id]).catch(() => undefined);
    throw err;
  }
  // Without -v: the new container mounts the old one's volumes, anonymous ones included.
  await exec('rm', [id]).catch((err) => console.error('could not remove the replaced container', err));
  return newId;
}

/** Opens Docker Desktop's own terminal for the container. */
export const openTerminal = (id: string) => ddClient.desktopUI.navigate.viewContainerTerminal(id);
/** Opens the container's page in Docker Desktop. */
export const openInDocker = (id: string) => ddClient.desktopUI.navigate.viewContainer(id);

/** Extracts a readable message from an exec error (which carries stderr) or any other error. */
export function errorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { stderr?: string; message?: string };
    if (e.stderr) return e.stderr.trim();
    if (e.message) return e.message;
  }
  return String(err);
}
