/** Subset of the Docker Engine API container summary returned by `listContainers`. */
export interface ContainerInfo {
  Id: string;
  Image: string;
  State: string; // running | exited | paused | restarting | created | dead | removing
  Status: string; // human readable, e.g. "Up 5 minutes"
  // The Engine API returns null (not []) for stopped containers.
  Ports: { IP?: string; PrivatePort: number; PublicPort?: number; Type: string }[] | null;
  Names: string[] | null;
  Labels: Record<string, string> | null;
}

export type ContainerAction = 'start' | 'stop' | 'restart' | 'delete';

export const COMPOSE_PROJECT_LABEL = 'com.docker.compose.project';
export const COMPOSE_SERVICE_LABEL = 'com.docker.compose.service';
