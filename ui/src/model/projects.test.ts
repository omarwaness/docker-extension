import { describe, expect, it } from 'vitest';
import {
  availableProjectActions,
  buildProjects,
  composeProjectName,
  configFileList,
  dirname,
  quote,
  rememberProjects,
  type Project,
} from './projects';
import {
  COMPOSE_CONFIG_FILES_LABEL,
  COMPOSE_PROJECT_LABEL,
  COMPOSE_SERVICE_LABEL,
  COMPOSE_WORKING_DIR_LABEL,
  DEVCONTAINER_FOLDER_LABEL,
  EXTENSION_API_LABEL,
  TESTCONTAINERS_LABEL,
  type ContainerInfo,
} from './types';

let n = 0;
const c = (labels: Record<string, string> = {}, state = 'running'): ContainerInfo => ({
  Id: `id${++n}`,
  Image: 'img',
  State: state,
  Status: '',
  Ports: null,
  Names: [`/c${n}`],
  Labels: labels,
});
const compose = (project: string, extra: Record<string, string> = {}, state = 'running') =>
  c({ [COMPOSE_PROJECT_LABEL]: project, [COMPOSE_SERVICE_LABEL]: 'svc', ...extra }, state);

describe('buildProjects', () => {
  it('groups containers by kind', () => {
    const projects = buildProjects(
      [
        compose('shop', { [COMPOSE_WORKING_DIR_LABEL]: '/src/shop', [COMPOSE_CONFIG_FILES_LABEL]: '/src/shop/compose.yaml' }),
        compose('shop'),
        c({ [TESTCONTAINERS_LABEL]: 'true' }),
        c({ [DEVCONTAINER_FOLDER_LABEL]: 'C:\\code\\my-app' }),
        c({ [EXTENSION_API_LABEL]: '0.3' }),
        c(),
      ],
      {},
    );
    const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
    expect(byId['compose:shop'].containers).toHaveLength(2);
    expect(byId['compose:shop'].workingDir).toBe('/src/shop');
    expect(byId['compose:shop'].configFiles).toBe('/src/shop/compose.yaml');
    expect(byId.testcontainers.kind).toBe('testcontainers');
    expect(byId['dev:my-app'].kind).toBe('devcontainer');
    expect(byId.extensions.system).toBe(true);
    expect(byId.other.kind).toBe('other');
  });

  it('puts containers run by an extension (no service label) in Other containers', () => {
    const [p] = buildProjects([c({ [COMPOSE_PROJECT_LABEL]: 'me_my-ext-desktop-extension' })], {});
    expect(p.id).toBe('other');
  });

  it('treats a compose project opened as a Dev Container as one', () => {
    const [p] = buildProjects([compose('app', { [DEVCONTAINER_FOLDER_LABEL]: '/src/app' })], {});
    expect(p).toMatchObject({ id: 'compose:app', kind: 'devcontainer' });
  });

  it('adds remembered projects that have no containers', () => {
    const projects = buildProjects([], {
      'compose:old': { name: 'old', kind: 'compose', configFiles: '/x/compose.yaml', lastSeen: 1 },
    });
    expect(projects).toEqual([expect.objectContaining({ id: 'compose:old', remembered: true, containers: [] })]);
  });

  it('orders Other first, then live before remembered, running before stopped, then by name', () => {
    const projects = buildProjects(
      [compose('zeta'), compose('beta', {}, 'exited'), compose('alpha'), c()],
      { 'compose:remembered': { name: 'aaa', kind: 'compose', lastSeen: 1 } },
    );
    expect(projects.map((p) => p.id)).toEqual([
      'other',
      'compose:alpha',
      'compose:zeta',
      'compose:beta',
      'compose:remembered',
    ]);
  });
});

describe('rememberProjects', () => {
  const live: Project = {
    id: 'compose:shop',
    name: 'shop',
    kind: 'compose',
    containers: [],
    system: false,
    configFiles: '/a.yaml',
  };

  it('remembers new compose projects and skips other kinds', () => {
    const next = rememberProjects([live, { ...live, id: 'other', kind: 'other' }], {});
    expect(Object.keys(next ?? {})).toEqual(['compose:shop']);
  });

  it('returns null when nothing changed', () => {
    const known = { 'compose:shop': { name: 'shop', kind: 'compose' as const, configFiles: '/a.yaml', lastSeen: 1 } };
    expect(rememberProjects([live], known)).toBeNull();
    expect(rememberProjects([{ ...live, configFiles: '/b.yaml' }], known)).not.toBeNull();
  });
});

describe('availableProjectActions', () => {
  const project = (containers: ContainerInfo[], configFiles?: string): Project => ({
    id: 'compose:p',
    name: 'p',
    kind: 'compose',
    containers,
    system: false,
    configFiles,
  });

  it('offers nothing for projects Compose does not manage', () => {
    expect(availableProjectActions({ ...project([c()]), id: 'other' })).toEqual([]);
  });

  it('offers up and delete for a stopped-and-removed project with files', () => {
    expect(availableProjectActions(project([], '/c.yaml'))).toEqual(['up', 'delete']);
  });

  it('depends on what is running', () => {
    expect(availableProjectActions(project([c({}, 'running')]))).toEqual(['stop', 'restart', 'down', 'delete']);
    expect(availableProjectActions(project([c({}, 'running'), c({}, 'exited')], '/c.yaml'))).toEqual([
      'start',
      'stop',
      'restart',
      'down',
      'recreate',
      'delete',
    ]);
  });
});

describe('helpers', () => {
  it('composeProjectName', () => {
    expect(composeProjectName({ id: 'compose:shop' } as Project)).toBe('shop');
    expect(composeProjectName({ id: 'dev:shop' } as Project)).toBeUndefined();
  });
  it('configFileList', () => {
    expect(configFileList({ configFiles: ' a.yaml, b.yaml ,' } as Project)).toEqual(['a.yaml', 'b.yaml']);
    expect(configFileList({} as Project)).toEqual([]);
  });
  it('dirname keeps separators', () => {
    expect(dirname('C:\\code\\app\\compose.yaml')).toBe('C:\\code\\app');
    expect(dirname('/src/app/compose.yaml')).toBe('/src/app');
  });
  it('quote only when needed', () => {
    expect(quote('C:\\code\\app')).toBe('C:\\code\\app');
    expect(quote('/my files/x')).toBe('"/my files/x"');
  });
});
