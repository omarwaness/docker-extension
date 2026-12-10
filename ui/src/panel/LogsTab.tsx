import { streamLogs } from '../api/docker';
import { LogView } from './LogView';
import type { TabProps } from './ServicePanel';

export function LogsTab({ container }: TabProps) {
  // `docker logs -f` exits when the container stops, so start a new stream each time it (re)starts.
  const running = container.State === 'running';
  return (
    <LogView
      streamKey={`${container.Id}/${running}`}
      start={(onLine, onClose) => streamLogs(container.Id, onLine, onClose)}
      endedReason="container stopped"
    />
  );
}
