import { createDockerDesktopClient } from '@docker/extension-api-client';
import type {
  ContainerAction,
  ContainerInfo,
  ContainerInspect,
  ContainerStats,
  ProjectAction,
} from '../model/types';
import { quote } from '../model/projects';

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
 * Runs `docker compose <args>` on the host, calling `onLine` with each line it prints.
 * Rejects with the last lines of output (as `stderr`, so `errorMessage` reads it) if Compose fails.
 */
function runCompose(args: string[], onLine?: (line: string) => void): Promise<void> {
  const tail: string[] = [];
  return new Promise((resolve, reject) => {
    ddClient.docker.cli.exec('compose', ['--ansi', 'never', ...args], {
      stream: {
        onOutput: (data: { stdout?: string; stderr?: string }) => {
          const line = (data.stderr ?? data.stdout ?? '').trim();
          if (!line) return;
          tail.push(line);
          if (tail.length > ERROR_TAIL_LINES) tail.shift();
          onLine?.(line);
        },
        onError: (err: unknown) => reject(err),
        onClose: (exitCode: number) =>
          exitCode === 0 ? resolve() : reject({ stderr: tail.join('\n') || `docker compose exited with code ${exitCode}` }),
        splitOutputLines: true,
      },
    });
  });
}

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

export async function statsOnce(id: string): Promise<ContainerStats> {
  const result = await ddClient.docker.cli.exec('stats', [
    '--no-stream',
    '--format',
    '"{{json .}}"',
    id,
  ]);
  const raw = result.parseJsonObject() as Record<string, string>;
  return {
    cpu: percent(raw.CPUPerc),
    memPct: percent(raw.MemPerc),
    memUsage: raw.MemUsage,
    netIO: raw.NetIO,
    blockIO: raw.BlockIO,
    pids: raw.PIDs,
  };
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
