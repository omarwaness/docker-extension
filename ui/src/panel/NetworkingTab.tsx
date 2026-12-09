import { Link, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { ddClient } from '../api/docker';
import type { TabProps } from './ServicePanel';

export function NetworkingTab({ inspect }: TabProps) {
  // Docker lists each published port once for IPv4 and once for IPv6; show it once.
  const ports: { container: string; hostIp: string; hostPort?: string }[] = [];
  for (const [containerPort, bindings] of Object.entries(inspect.NetworkSettings.Ports ?? {})) {
    if (!bindings || bindings.length === 0) {
      ports.push({ container: containerPort, hostIp: '' });
      continue;
    }
    const seen = new Set<string>();
    for (const b of bindings) {
      if (!b.HostPort || seen.has(b.HostPort)) continue;
      seen.add(b.HostPort);
      ports.push({ container: containerPort, hostIp: b.HostIp ?? '', hostPort: b.HostPort });
    }
  }
  const networks = Object.entries(inspect.NetworkSettings.Networks ?? {});

  return (
    <Stack sx={{ p: 2 }} spacing={3}>
      <Stack spacing={1}>
        <Typography variant="subtitle2">Ports</Typography>
        {ports.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {inspect.State.Status === 'running' ? 'No exposed ports.' : 'Ports are shown while the container runs.'}
          </Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Container</TableCell>
                <TableCell>Host</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {ports.map((p) => (
                <TableRow key={`${p.container}-${p.hostPort ?? ''}`}>
                  <TableCell sx={{ fontFamily: 'monospace' }}>{p.container}</TableCell>
                  <TableCell sx={{ fontFamily: 'monospace' }}>
                    {p.hostPort ? (
                      <Link
                        component="button"
                        onClick={() => ddClient.host.openExternal(`http://localhost:${p.hostPort}`)}
                      >
                        {`${p.hostIp && p.hostIp !== '0.0.0.0' ? p.hostIp : 'localhost'}:${p.hostPort}`}
                      </Link>
                    ) : (
                      <Typography variant="body2" color="text.secondary" component="span">
                        not published
                      </Typography>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Stack>
      <Stack spacing={1}>
        <Typography variant="subtitle2">Networks</Typography>
        {networks.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            Not attached to any network.
          </Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Network</TableCell>
                <TableCell>IP address</TableCell>
                <TableCell>Aliases</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {networks.map(([name, net]) => (
                <TableRow key={name}>
                  <TableCell>{name}</TableCell>
                  <TableCell sx={{ fontFamily: 'monospace' }}>{net.IPAddress || '—'}</TableCell>
                  <TableCell sx={{ wordBreak: 'break-all' }}>{(net.Aliases ?? []).join(', ') || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Stack>
    </Stack>
  );
}
