"use client";

import { useEffect, useRef } from "react";
import { useRouter, useParams, notFound } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { useMusicSheet } from "@/hooks/use-music-sheet";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { MusicPlayer } from "@/components/music/music-player";
import Link from "next/link";

export default function ViewMusicPage() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  const { sheet, contents, loading, notFound: sheetNotFound } = useMusicSheet(id);
  // Opened via a legacy numeric URL - move to the canonical uuid URL
  const needsRedirect = !!sheet && sheet.uuid !== id;

  useEffect(() => {
    if (needsRedirect) router.replace(`/music/view/${sheet.uuid}`);
  }, [needsRedirect, sheet, router]);

  // Record one view per displayed sheet (ref guards against StrictMode double effects)
  const trackedUuid = useRef<string | null>(null);
  useEffect(() => {
    if (!sheet || needsRedirect || trackedUuid.current === sheet.uuid) return;
    trackedUuid.current = sheet.uuid;
    api.post(`/music/${sheet.uuid}/view`).catch(() => {});
  }, [sheet, needsRedirect]);

  useEffect(() => {
    if (sheet) document.title = `${sheet.title} | Misc Dulare`;
  }, [sheet]);

  if (sheetNotFound) notFound();

  if (loading || needsRedirect) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Loading music sheet...</p>
      </div>
    );
  }

  if (!sheet) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Music sheet not found</p>
      </div>
    );
  }

  return (
    <div className="p-8 space-y-6">
      <div className="flex justify-between items-center">
        {user && (
          <>
            <Button variant="outline" onClick={() => router.push("/")}>
              Back to List
            </Button>
            {sheet.canEdit && (
              <Link href={`/music/edit/${sheet.uuid}`}>
                <Button>Edit</Button>
              </Link>
            )}
          </>
        )}
      </div>

      <MusicPlayer contents={contents} title={sheet.title} />
    </div>
  );
}
