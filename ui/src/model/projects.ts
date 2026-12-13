import type { KnownProjects } from './knownProjects';
import {
  COMPOSE_CONFIG_FILES_LABEL,
  COMPOSE_PROJECT_LABEL,
  COMPOSE_SERVICE_LABEL,
  COMPOSE_WORKING_DIR_LABEL,
  DEVCONTAINER_FOLDER_LABEL,
  EXTENSION_API_LABEL,
  TESTCONTAINERS_LABEL,
  type ContainerInfo,
  type ProjectAction,
} from './types';

export type ProjectKind = 'compose' | 'devcontainer' | 'testcontainers' | 'extension' | 'other';

export interface Project {
  /** Stable key, e.g. `compose:shop-api`, `dev:my-app`, `other`. Used for navigation and saved positions. */
  id: string;
  name: string;
  kind: ProjectKind;
  containers: ContainerInfo[];
  /** Hidden unless "Show system containers" is on (Docker Desktop hides these too). */
  system: boolean;
  workingDir?: string;
  configFiles?: string;
  /** Not running: no containers left, restored from the remembered projects. */
  remembered?: boolean;
}

export const OTHER_PROJECT_ID = 'other';
export const KIND_LABELS: Record<ProjectKind, string> = {
  compose: 'Compose',
  devcontainer: 'Dev Container',
  testcontainers: 'Testcontainers',
  extension: 'Extensions',
  other: 'Standalone',
};
/** Kinds worth remembering after their containers are gone. */
export const REMEMBERED_KINDS: ProjectKind[] = ['compose', 'devcontainer'];

export function containerName(c: ContainerInfo): string {
  return (c.Names?.[0] ?? c.Id.slice(0, 12)).replace(/^\//, '');
}

const basename = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

type Key = Pick<Project, 'id' | 'name' | 'kind' | 'system'>;

/** Which project a container belongs to. First match wins. */
function classify(c: ContainerInfo): Key {
  const labels = c.Labels ?? {};
  const compose = labels[COMPOSE_PROJECT_LABEL];
  const extensionProject = compose?.endsWith('-desktop-extension');
  // Docker Desktop stamps the extension's compose project label on containers an extension starts with
  // `docker run` (e.g. from our Run container dialog). Unlike the extension's own backend they have no
  // service label and no extension API label: they are the user's containers, so they go in "Other".
  if (extensionProject && !labels[EXTENSION_API_LABEL] && !labels[COMPOSE_SERVICE_LABEL]) {
    return { id: OTHER_PROJECT_ID, name: 'Other containers', kind: 'other', system: false };
  }
  if (labels[EXTENSION_API_LABEL] || extensionProject) {
    return { id: 'extensions', name: 'Docker extensions', kind: 'extension', system: true };
  }
  if (labels[TESTCONTAINERS_LABEL] === 'true') {
    return { id: 'testcontainers', name: 'Test containers', kind: 'testcontainers', system: false };
  }
  if (compose) return { id: `compose:${compose}`, name: compose, kind: 'compose', system: false };
  const devFolder = labels[DEVCONTAINER_FOLDER_LABEL];
  if (devFolder) {
    const name = basename(devFolder);
    return { id: `dev:${name}`, name, kind: 'devcontainer', system: false };
  }
  return { id: OTHER_PROJECT_ID, name: 'Other containers', kind: 'other', system: false };
}

export const runningCount = (p: Project) => p.containers.filter((c) => c.State === 'running').length;

const COMPOSE_ID_PREFIX = 'compose:';

/**
 * The Compose project name, or undefined when the project isn't one Compose manages. The id is used rather
 * than the kind because a compose project opened as a Dev Container changes kind but keeps its id.
 * Extension backends are grouped under `extensions`, so they never get project actions.
 */
export function composeProjectName(p: Project): string | undefined {
  return p.id.startsWith(COMPOSE_ID_PREFIX) ? p.id.slice(COMPOSE_ID_PREFIX.length) : undefined;
}

/** Actions shown as buttons in the canvas header; the rest go in its overflow menu. */
export const PRIMARY_PROJECT_ACTIONS: ProjectAction[] = ['up', 'start', 'stop', 'restart', 'down'];

/** Project actions that make sense in the project's current state, in display order. */
export function availableProjectActions(p: Project): ProjectAction[] {
  if (!composeProjectName(p)) return [];
  const actions: ProjectAction[] = [];
  if (p.containers.length === 0) {
    if (p.configFiles) actions.push('up');
  } else {
    const running = runningCount(p);
    if (running < p.containers.length) actions.push('start');
    if (running > 0) actions.push('stop', 'restart');
    actions.push('down');
    if (p.configFiles) actions.push('recreate');
  }
  actions.push('delete');
  return actions;
}

/** Folder that contains a file, keeping the path's own separators. */
export const dirname = (path: string) => path.replace(/[\\/][^\\/]*$/, '') || path;

/** Shell-quotes a path only when it needs it. */
export const quote = (s: string) => (/^[\w./:\\-]+$/.test(s) ? s : `"${s}"`);

/** The compose service a container runs, when its project's files are known (so the service can be edited in them). */
export function composeServiceOf(container: ContainerInfo) {
  const labels = container.Labels ?? {};
  const project = labels[COMPOSE_PROJECT_LABEL];
  const service = labels[COMPOSE_SERVICE_LABEL];
  const configFiles = (labels[COMPOSE_CONFIG_FILES_LABEL] ?? '').split(',').map((f) => f.trim()).filter(Boolean);
  // Extensions' own backends are compose projects too, but not the user's to edit.
  if (!project || !service || configFiles.length === 0 || project.endsWith('-desktop-extension')) return null;
  return { project, service, configFiles };
}

/** The compose files a project was last run with. */
export const configFileList = (p: Project): string[] =>
  p.configFiles?.split(',').map((f) => f.trim()).filter(Boolean) ?? [];

/**
 * Groups containers into projects and adds remembered projects that have no containers left.
 * Order: live before remembered; "Other containers" last among live ones; running first; then by name.
 */
export function buildProjects(containers: ContainerInfo[], known: KnownProjects): Project[] {
  const projects = new Map<string, Project>();
  for (const c of containers) {
    const key = classify(c);
    let p = projects.get(key.id);
    if (!p) {
      p = { ...key, containers: [] };
      projects.set(key.id, p);
    }
    p.containers.push(c);
    const labels = c.Labels ?? {};
    p.workingDir ??= labels[COMPOSE_WORKING_DIR_LABEL] || labels[DEVCONTAINER_FOLDER_LABEL] || undefined;
    p.configFiles ??= labels[COMPOSE_CONFIG_FILES_LABEL] || undefined;
    // A compose project opened as a VS Code Dev Container.
    if (p.kind === 'compose' && labels[DEVCONTAINER_FOLDER_LABEL]) p.kind = 'devcontainer';
  }

  for (const [id, k] of Object.entries(known)) {
    if (projects.has(id)) continue;
    projects.set(id, {
      id,
      name: k.name,
      kind: k.kind,
      containers: [],
      system: false,
      workingDir: k.workingDir,
      configFiles: k.configFiles,
      remembered: true,
    });
  }

  // "Other containers" always comes first; then live before remembered, running before stopped.
  const rank = (p: Project) => [p.kind === 'other' ? 0 : 1, p.remembered ? 1 : 0, runningCount(p) > 0 ? 0 : 1];
  return [...projects.values()].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return a.name.localeCompare(b.name);
  });
}

/** Returns the remembered projects updated with the live ones, or null when nothing changed. */
export function rememberProjects(projects: Project[], known: KnownProjects): KnownProjects | null {
  let next: KnownProjects | null = null;
  for (const p of projects) {
    if (p.remembered || !REMEMBERED_KINDS.includes(p.kind)) continue;
    const k = known[p.id];
    if (k && k.name === p.name && k.kind === p.kind && k.workingDir === p.workingDir && k.configFiles === p.configFiles) {
      continue;
    }
    next ??= { ...known };
    next[p.id] = { name: p.name, kind: p.kind, workingDir: p.workingDir, configFiles: p.configFiles, lastSeen: Date.now() };
  }
  return next;
}
