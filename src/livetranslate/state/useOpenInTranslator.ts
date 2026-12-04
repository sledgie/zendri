import { useCallback } from "react";
import type { MediaItem, MediaSource } from "../types";
import { useApp } from "./AppContext";
import { useMediaLoader, usePlayback } from "./SessionContext";

/**
 * Shared action for "Play" / "Translate" from anywhere in the app:
 * loads the media into the session (asking first if it would replace a running translation),
 * selects the matching source tab and opens Live Translator.
 */
export function useOpenInTranslator() {
  const { navigate, setTranslatorSource } = useApp();
  const load = useMediaLoader();
  const { play } = usePlayback();

  return useCallback(
    async (media: MediaItem, source: MediaSource, opts: { play?: boolean } = {}): Promise<boolean> => {
      const ok = await load(media, source);
      if (!ok) return false;
      setTranslatorSource(source.type);
      navigate("translator");
      if (opts.play) play();
      return true;
    },
    [load, navigate, setTranslatorSource, play],
  );
}
