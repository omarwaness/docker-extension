/** What the Run container dialog collects, turned into a container create body by `createBody`. */
export interface RunSpec {
  image: string;
  name: string;
  ports: { host: string; container: string }[];
  env: { key: string; value: string }[];
  volumes: { source: string; target: string }[];
  restart: RestartPolicy;
  command: string;
  /** Compose services this one starts after (`depends_on`); only used when adding a service to a project. */
  dependsOn: string[];
}

export type RestartPolicy = 'no' | 'unless-stopped' | 'always' | 'on-failure';
export const RESTART_POLICIES: RestartPolicy[] = ['no', 'unless-stopped', 'always', 'on-failure'];

export const emptySpec = (image = ''): RunSpec => ({
  image,
  name: '',
  ports: [],
  env: [],
  volumes: [],
  restart: 'no',
  command: '',
  dependsOn: [],
});

/** Splits a command line on spaces, keeping "double" or 'single' quoted parts together. */
export function splitCommand(command: string): string[] {
  return [...command.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}

const NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const PORT = /^\d{1,5}$/;
const CONTAINER_PORT = /^\d{1,5}(\/(tcp|udp|sctp))?$/;
const ENV_KEY = /^[^=\s]+$/;
const validPort = (p: string) => PORT.test(p) && +p >= 1 && +p <= 65535;

/** Errors keyed by field (`image`, `name`, `ports.0.host`, …). Rows left fully empty are ignored. */
export function validate(spec: RunSpec, takenNames: Set<string>): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!spec.image.trim()) errors.image = 'Pick or type an image';
  const name = spec.name.trim();
  if (name && !NAME.test(name)) errors.name = 'Letters, digits, _ . - only; must start with a letter or digit';
  else if (name && takenNames.has(name)) errors.name = 'A container with this name already exists';

  spec.ports.forEach((p, i) => {
    if (!p.host && !p.container) return;
    if (p.host && !validPort(p.host)) errors[`ports.${i}.host`] = '1–65535';
    if (!CONTAINER_PORT.test(p.container) || !validPort(p.container.split('/')[0]))
      errors[`ports.${i}.container`] = 'e.g. 80 or 53/udp';
  });
  spec.env.forEach((e, i) => {
    if (!e.key && !e.value) return;
    if (!ENV_KEY.test(e.key)) errors[`env.${i}.key`] = 'No spaces or =';
  });
  spec.volumes.forEach((v, i) => {
    if (!v.source && !v.target) return;
    if (!v.source.trim()) errors[`volumes.${i}.source`] = 'Volume name or host path';
    if (!v.target.startsWith('/')) errors[`volumes.${i}.target`] = 'Absolute path, e.g. /data';
  });
  return errors;
}

/**
 * A Windows path (`C:\\data`, `C:/data`) as Docker Desktop's VM sees it. The backend talks to the engine in the
 * VM directly, so nothing translates host paths for it the way the docker CLI on the host does.
 */
export function enginePath(path: string, windows: boolean): string {
  const m = windows ? /^([A-Za-z]):[\\/]?(.*)$/.exec(path) : null;
  return m ? `/run/desktop/mnt/host/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}` : path;
}

/** "80" → "80/tcp"; "53/udp" stays. */
const withProto = (port: string) => (port.includes('/') ? port : `${port}/tcp`);

/**
 * The Docker Engine API body for `POST /containers/create` (the extension backend sends it). Values go in as
 * JSON, so nothing needs quoting. `windows`: translate Windows host paths in volumes.
 */
export function createBody(spec: RunSpec, windows: boolean): Record<string, unknown> {
  const exposed: Record<string, object> = {};
  const bindings: Record<string, { HostPort: string }[]> = {};
  for (const p of spec.ports) {
    if (!p.container) continue;
    const key = withProto(p.container);
    exposed[key] = {};
    // An empty HostPort lets Docker pick a free one.
    bindings[key] = [...(bindings[key] ?? []), { HostPort: p.host }];
  }
  const command = splitCommand(spec.command);
  return {
    Image: spec.image.trim(),
    Env: spec.env.filter((e) => e.key).map((e) => `${e.key}=${e.value}`),
    ...(command.length > 0 ? { Cmd: command } : {}),
    ExposedPorts: exposed,
    HostConfig: {
      PortBindings: bindings,
      // Binds (not Mounts) so a missing host directory is created, as `docker run -v` does.
      Binds: spec.volumes
        .filter((v) => v.source.trim() && v.target)
        .map((v) => `${enginePath(v.source.trim(), windows)}:${v.target}`),
      RestartPolicy: { Name: spec.restart },
    },
  };
}
