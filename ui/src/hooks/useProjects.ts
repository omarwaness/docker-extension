import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadKnownProjects, saveKnownProjects, type KnownProject } from '../model/knownProjects';
import { buildProjects, rememberProjects } from '../model/projects';
import { useContainers } from './useContainers';

const NONE: ReadonlySet<string> = new Set();

/** Live projects built from the containers, plus remembered compose projects that are no longer running. */
export function useProjects() {
  const { containers, loading, error, refresh } = useContainers();
  const [known, setKnown] = useState(loadKnownProjects);
  // Deleted projects stay hidden until their containers are gone. Otherwise the remember effect below would
  // save them again from containers that `docker events` hasn't reported as removed yet.
  const [deleted, setDeleted] = useState(NONE);
  const all = useMemo(() => buildProjects(containers, known), [containers, known]);
  const projects = useMemo(
    () => (deleted.size === 0 ? all : all.filter((p) => !deleted.has(p.id))),
    [all, deleted],
  );

  useEffect(() => {
    const next = rememberProjects(projects, known);
    if (next) {
      saveKnownProjects(next);
      setKnown(next);
    }
  }, [projects, known]);

  // A deleted project whose containers are gone can show up again if it's started later.
  useEffect(() => {
    if (deleted.size === 0) return;
    const stillThere = [...deleted].filter((id) => all.some((p) => p.id === id && p.containers.length > 0));
    if (stillThere.length < deleted.size) setDeleted(new Set(stillThere));
  }, [all, deleted]);

  const forget = useCallback((id: string) => {
    setKnown((prev) => {
      const { [id]: _removed, ...rest } = prev;
      saveKnownProjects(rest);
      return rest;
    });
  }, []);

  /** Removes a project from the list for good. Its containers should already be gone or going. */
  const remove = useCallback(
    (id: string) => {
      setDeleted((prev) => new Set(prev).add(id));
      forget(id);
    },
    [forget],
  );

  /** Lists a project that isn't running yet, e.g. one added from a compose file. */
  const add = useCallback((id: string, project: Omit<KnownProject, 'lastSeen'>) => {
    setKnown((prev) => {
      const next = { ...prev, [id]: { ...project, lastSeen: Date.now() } };
      saveKnownProjects(next);
      return next;
    });
  }, []);

  return { projects, containers, loading, error, refresh, forget, remove, add };
}
