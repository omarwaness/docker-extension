import { createDockerDesktopClient } from '@docker/extension-api-client';
import type {
  ContainerAction,
  ContainerInfo,
  ContainerInspect,
  ContainerStats,
} from '../model/types';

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
