import type { ProjectKind } from './projects';

/** A project seen earlier, kept so it stays listed after `docker compose down` removes its containers. */
export interface KnownProject {
  name: string;
  kind: ProjectKind;
  workingDir?: string;
  configFiles?: string;
  lastSeen: number;
}
export type KnownProjects = Record<string, KnownProject>;

const STORAGE_KEY = 'known-projects-v1';

export function loadKnownProjects(): KnownProjects {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function saveKnownProjects(known: KnownProjects) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(known));
}
