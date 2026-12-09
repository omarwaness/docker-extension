import { createDockerDesktopClient } from '@docker/extension-api-client';
import type { ContainerAction, ContainerInfo } from '../model/types';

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

/** Extracts a readable message from an exec error (which carries stderr) or any other error. */
export function errorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { stderr?: string; message?: string };
    if (e.stderr) return e.stderr.trim();
    if (e.message) return e.message;
  }
  return String(err);
}
