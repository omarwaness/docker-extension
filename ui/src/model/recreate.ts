import type { ContainerInspect } from './types';

export type EnvVar = { key: string; value: string };

/** `KEY=value` entries → rows. An entry without `=` is a key with an empty value. */
export const parseEnv = (entries: string[] | null | undefined): EnvVar[] =>
  (entries ?? []).map((entry) => {
    const i = entry.indexOf('=');
    return i < 0 ? { key: entry, value: '' } : { key: entry.slice(0, i), value: entry.slice(i + 1) };
  });

/**
 * Labels Docker Desktop and Compose manage themselves. They aren't copied onto the new container, so one that
 * Docker Desktop had marked as part of this extension comes back as a normal container.
 */
const MANAGED_LABEL = /^com\.docker\.(compose\.|desktop\.extension)/;

/** The whole of `docker inspect`, not just the fields the panel types: recreating copies all of it. */
type RawInspect = ContainerInspect & {
  Config: Record<string, unknown>;
  HostConfig: Record<string, unknown> & { Mounts?: { Type: string }[] | null };
};

/**
 * The Docker Engine API body for `POST /containers/create` that recreates `inspect` with environment `env`.
 * Copies the container's whole config and host config (ports, restart policy, limits, capabilities, devices,
 * network mode, …), pins the image by ID so a moved tag can't swap it, re-mounts every volume and bind it had
 * (anonymous volumes by name, so their data stays), and reconnects it to all its networks.
 * Only variables that differ from the image's own are passed, so image defaults keep coming from the image.
 */
export function recreateBody(inspect: ContainerInspect, env: EnvVar[], imageEnv: string[]): Record<string, unknown> {
  const raw = inspect as RawInspect;
  // The old hostname defaults to the old container's short ID; let Docker give the new one its own.
  const { Hostname: _hostname, Domainname: _domainname, ...config } = raw.Config;

  const fromImage = new Set(imageEnv);
  const labels = Object.fromEntries(
    Object.entries(inspect.Config.Labels ?? {}).filter(([key]) => !MANAGED_LABEL.test(key)),
  );

  const mounts = [
    // tmpfs mounts only exist in the host config; the rest are taken from the container's actual mounts.
    ...(raw.HostConfig.Mounts ?? []).filter((m) => m.Type === 'tmpfs'),
    ...(inspect.Mounts ?? [])
      .filter((m) => m.Type === 'volume' || m.Type === 'bind')
      .map((m) => ({
        Type: m.Type,
        Source: m.Type === 'volume' ? m.Name : m.Source,
        Target: m.Destination,
        ReadOnly: !m.RW,
      })),
  ];

  // host, none and container:<id> network modes can't have networks attached.
  const mode = inspect.HostConfig.NetworkMode ?? 'default';
  const attachable = !['host', 'none'].includes(mode) && !mode.startsWith('container:');
  const networks = attachable ? Object.keys(inspect.NetworkSettings.Networks ?? {}) : [];

  return {
    ...config,
    Image: inspect.Image,
    Env: env.filter((e) => e.key && !fromImage.has(`${e.key}=${e.value}`)).map((e) => `${e.key}=${e.value}`),
    Labels: labels,
    HostConfig: { ...raw.HostConfig, Binds: null, Mounts: mounts },
    NetworkingConfig: { EndpointsConfig: Object.fromEntries(networks.map((n) => [n, {}])) },
  };
}
