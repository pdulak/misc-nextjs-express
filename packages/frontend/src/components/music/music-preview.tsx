"use client";

import { useEffect, useMemo, useState } from "react";
import type { MusicContents } from "@/lib/types";
import { MusicPlayer } from "@/components/music/music-player";

interface MusicPreviewProps {
  contents: MusicContents;
  disableSticky?: boolean;
}

// Editor preview: the view page's player, fed with the text once typing pauses
export function MusicPreview({ contents, disableSticky = false }: MusicPreviewProps) {
  const text = contents.allVoices || "";
  const [debouncedText, setDebouncedText] = useState(text);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedText(text), 1000);
    return () => clearTimeout(timer);
  }, [text]);

  const previewContents = useMemo<MusicContents>(() => ({ allVoices: debouncedText, voices: [] }), [debouncedText]);

  return <MusicPlayer contents={previewContents} disableSticky={disableSticky} />;
}
