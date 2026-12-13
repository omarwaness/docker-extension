import { useCallback, useEffect, useState } from 'react';
import { composeState, ddClient, deployCompose, errorMessage } from '../api/docker';
import { pendingChanges, pendingCount, COMPOSE_CONFIG_HASH_LABEL, type PendingChanges } from '../model/pending';
import { composeProjectName, configFileList, type Project } from '../model/projects';

export interface PendingState {
  /** Null until known, and for projects whose compose files aren't known. */
  pending: PendingChanges | null;
  count: number;
  /** Why the files couldn't be compared (e.g. they're invalid), if they couldn't. */
  error: string | null;
  deploying: boolean;
  progress: string | null;
  /** Compares again, e.g. after the compose file was saved. */
  reload: () => void;
  /** Resolves to whether it deployed: false if it failed, or there was nothing it could deploy. */
  deploy: () => Promise<boolean>;
}

/**
 * What differs between a compose project's files and its containers (see `pendingChanges`), and a deploy
 * that brings the containers in line. Compares again when the containers change or `reload` is called.
 */
export function usePendingChanges(project: Project | undefined): PendingState {
  const [pending, setPending] = useState<PendingChanges | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deploying, setDeploying] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  const name = project && composeProjectName(project);
  const files = project ? configFileList(project) : [];
  const filesKey = files.join(',');
  // Only which containers exist and what they were made from matter, not their state.
  const containersKey = (project?.containers ?? [])
    .map((c) => `${c.Id}:${c.Labels?.[COMPOSE_CONFIG_HASH_LABEL] ?? ''}`)
    .sort()
    .join(',');

  useEffect(() => {
    setPending(null);
    setError(null);
  }, [name, filesKey]);

  useEffect(() => {
    if (!project || !name || files.length === 0) return;
    let cancelled = false;
    composeState(name, files)
      .then((state) => {
        if (cancelled) return;
        setPending(pendingChanges(name, project.containers, state));
        setError(null);
      })
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
    // The keys stand for `project`, which is a new object on every container list refresh.
  }, [name, filesKey, containersKey, reloads]);

  const reload = useCallback(() => setReloads((n) => n + 1), []);

  const deploy = async (): Promise<boolean> => {
    if (!name || !pending || deploying) return false;
    setDeploying(true);
    setProgress(null);
    try {
      await deployCompose(name, files, pending.removed.length > 0, setProgress);
      ddClient.desktopUI.toast.success(`Deployed the changes to ${name}`);
      return true;
    } catch (err) {
      ddClient.desktopUI.toast.error(`Failed to deploy ${name}: ${errorMessage(err)}`);
      return false;
    } finally {
      setDeploying(false);
      setProgress(null);
      reload();
    }
  };

  return { pending, count: pending ? pendingCount(pending) : 0, error, deploying, progress, reload, deploy };
}
