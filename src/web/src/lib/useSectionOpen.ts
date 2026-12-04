import { useCallback, useState } from "react";

const STORAGE_PREFIX = "bw.section.";

function readOpen(storageKey: string, defaultOpen: boolean): boolean {
  try {
    const stored = window.localStorage.getItem(STORAGE_PREFIX + storageKey);
    return stored === null ? defaultOpen : stored === "1";
  } catch {
    return defaultOpen;
  }
}

/**
 * Open/closed state of a section, remembered on this device (localStorage), so the page opens
 * the way the user left it. Use it directly when the page has to open the section itself.
 */
export function useSectionOpen(storageKey: string, defaultOpen = false): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(() => readOpen(storageKey, defaultOpen));
  const setOpen = useCallback(
    (value: boolean) => {
      setOpenState(value);
      try {
        window.localStorage.setItem(STORAGE_PREFIX + storageKey, value ? "1" : "0");
      } catch {
        // Private mode or full storage: the state still works for this visit.
      }
    },
    [storageKey],
  );
  return [open, setOpen];
}
