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

/**
 * Actions on a whole compose project. `up` starts it again from its compose files, `recreate` pulls newer
 * images and then runs `up`, and `delete` runs `down` (optionally removing volumes) and drops it from the list.
 */
export type ProjectAction = 'up' | 'start' | 'stop' | 'restart' | 'down' | 'recreate' | 'delete';

export type PortBinding = { HostIp?: string; HostPort?: string };

/** Subset of `docker inspect <container>` used by the details panel. */
export interface ContainerInspect {
  Id: string;
  Name: string;
  Created: string;
  State: {
    Status: string;
    StartedAt: string;
    FinishedAt: string;
    ExitCode: number;
    Error?: string;
    Health?: { Status: string };
  };
  Config: {
    Image: string;
    Env: string[] | null;
    Cmd: string[] | null;
    Entrypoint: string[] | null;
    WorkingDir: string;
    Labels: Record<string, string> | null;
  };
  HostConfig: {
    RestartPolicy?: { Name: string; MaximumRetryCount?: number };
  };
  NetworkSettings: {
    Ports: Record<string, PortBinding[] | null> | null;
    Networks: Record<string, { IPAddress: string; Aliases: string[] | null }> | null;
  };
  Mounts: {
    Type: string;
    Name?: string;
    Source: string;
    Destination: string;
    RW: boolean;
  }[];
}

/** One `docker stats --no-stream` sample. Percentages are numbers; byte columns stay as Docker formats them. */
export interface ContainerStats {
  cpu: number;
  memPct: number;
  memUsage: string; // e.g. "12.3MiB / 7.6GiB"
  netIO: string;
  blockIO: string;
  pids: string;
}

export type LogLine = { id: number; text: string; stderr: boolean };

export const COMPOSE_PROJECT_LABEL = 'com.docker.compose.project';
export const COMPOSE_SERVICE_LABEL = 'com.docker.compose.service';
export const COMPOSE_WORKING_DIR_LABEL = 'com.docker.compose.project.working_dir';
export const COMPOSE_CONFIG_FILES_LABEL = 'com.docker.compose.project.config_files';
export const DEVCONTAINER_FOLDER_LABEL = 'devcontainer.local_folder';
export const TESTCONTAINERS_LABEL = 'org.testcontainers';
/** Every Docker Desktop extension image carries this label, and image labels are copied onto its containers. */
export const EXTENSION_API_LABEL = 'com.docker.desktop.extension.api.version';
