import { useCallback, useEffect, useRef, useState } from 'react';
import { isPlaceholder } from '../model/pending';
import { OTHER_PROJECT_ID, type Project } from '../model/projects';
import { COMPOSE_SERVICE_LABEL, type ContainerInfo } from '../model/types';

/** How long to wait for a just-started container to show up in the list before giving up on selecting it. */
const PENDING_SELECT_MS = 10000;

interface SelectionOptions {
  containers: ContainerInfo[];
  /** The open project, if any. */
  project: Project | undefined;
  loading: boolean;
  refresh: () => void;
  /** Switches to a project's canvas without touching the selection. */
  navigate: (projectId: string) => void;
}

/**
 * Which container's details panel is open, including containers that are selected before they exist:
 * one just started from the Run dialog, or a service just added to the open project.
 */
export function useSelection({ containers, project, loading, refresh, navigate }: SelectionOptions) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const clearSelection = useCallback(() => setSelectedId(null), []);

  // Placeholders for services not deployed yet have no container to show details for.
  const selectNode = useCallback((id: string | null) => {
    if (!id || !isPlaceholder(id)) setSelectedId(id);
  }, []);

  // A container started from the Run dialog: open its canvas and select it once it shows up in the list.
  // It may arrive after the ID does, and selecting it earlier would make the effect below close the panel.
  const [pendingSelect, setPendingSelect] = useState<string | null>(null);
  const onRun = useCallback(
    (id: string) => {
      setSelectedId(null);
      navigate(OTHER_PROJECT_ID);
      setPendingSelect(id);
      refresh();
    },
    [navigate, refresh],
  );
  useEffect(() => {
    if (!pendingSelect) return;
    const found = containers.find((c) => c.Id.startsWith(pendingSelect));
    if (found) {
      setSelectedId(found.Id);
      setPendingSelect(null);
      return;
    }
    const timer = setTimeout(() => setPendingSelect(null), PENDING_SELECT_MS);
    return () => clearTimeout(timer);
  }, [pendingSelect, containers]);

  // A service just added to the open project: select its container once Compose has created it.
  const [pendingService, setPendingService] = useState<string | null>(null);
  const onAdded = useCallback(
    (service: string) => {
      setPendingService(service);
      refresh();
    },
    [refresh],
  );
  useEffect(() => {
    if (!pendingService) return;
    const found = project?.containers.find((c) => c.Labels?.[COMPOSE_SERVICE_LABEL] === pendingService);
    if (found) {
      setSelectedId(found.Id);
      setPendingService(null);
      return;
    }
    const timer = setTimeout(() => setPendingService(null), PENDING_SELECT_MS);
    return () => clearTimeout(timer);
  }, [pendingService, project]);

  const selected = containers.find((c) => c.Id === selectedId);
  // Keeps the panel's content on screen while it slides out after closing.
  const lastSelected = useRef<ContainerInfo>();
  if (selected) lastSelected.current = selected;

  // The selected container was removed: close its panel.
  useEffect(() => {
    // Not while a replacement is pending: the old container vanishing first is expected then.
    if (selectedId && !loading && !selected && !pendingSelect) setSelectedId(null);
  }, [selectedId, selected, loading, pendingSelect]);

  return {
    selectedId,
    /** The selected container, or undefined once it's gone or the panel is closed. */
    selected,
    /** The last selected container, still shown while the panel slides out. */
    shown: lastSelected.current,
    selectNode,
    clearSelection,
    onRun,
    onAdded,
    /** The selected container was replaced (e.g. recreated with new variables): select the new one. */
    onReplaced: setPendingSelect,
  };
}
