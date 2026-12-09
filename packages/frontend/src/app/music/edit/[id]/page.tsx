"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams, useSearchParams, notFound } from "next/navigation";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { AREAS } from "@/lib/permissions";
import { useMusicSheet } from "@/hooks/use-music-sheet";
import { api } from "@/lib/api";
import type { MusicContents } from "@/lib/types";
import { MusicPreview } from "@/components/music/music-preview";
import { MusicEditorLayout } from "@/components/music/music-editor-layout";
import { MusicForm } from "@/components/music/music-form";
import { handleMusicError } from "@/lib/music-utils";

export default function EditMusicPage() {
  useRequireAuth(AREAS.MUSIC);
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params.id as string;

  const { sheet, contents: initialContents, loading, notFound: sheetNotFound } = useMusicSheet(id);
  // Opened via a legacy numeric URL - move to the canonical uuid URL
  const needsRedirect = !!sheet && sheet.uuid !== id;
  const [title, setTitle] = useState("");
  const [abcContent, setAbcContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  useEffect(() => {
    if (needsRedirect) router.replace(`/music/edit/${sheet.uuid}`);
  }, [needsRedirect, sheet, router]);

  // Show success message if redirected from add page
  useEffect(() => {
    if (searchParams.get("created") === "true") {
      setSuccessMessage("✓ Music sheet created successfully!");
      // Clean up URL by removing query parameter
      router.replace(`/music/edit/${id}`, { scroll: false });
    }
  }, [searchParams, router, id]);

  // Sync form state when sheet data loads
  useEffect(() => {
    if (sheet) {
      setTitle(sheet.title);
      setAbcContent(initialContents.allVoices);
    }
  }, [sheet, initialContents]);

  // Auto-hide success message after 3 seconds
  useEffect(() => {
    if (successMessage) {
      const timer = setTimeout(() => setSuccessMessage(""), 3000);
      return () => clearTimeout(timer);
    }
  }, [successMessage]);

  const contents: MusicContents = {
    allVoices: abcContent,
    voices: [],
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSuccessMessage("");

    try {
      await api.put(`/music/${sheet!.uuid}`, {
        title,
        contents: JSON.stringify(contents),
      });
      setSuccessMessage("✓ Music sheet saved successfully!");
    } catch (error) {
      handleMusicError(error, "Failed to update music sheet");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/music/${sheet!.uuid}`);
      router.push("/");
    } catch (error) {
      handleMusicError(error, "Failed to delete music sheet");
    }
  };

  // Only the owner (or an admin) may edit; others get the same 404 as a missing sheet
  if (sheetNotFound || (sheet && !sheet.canEdit)) notFound();

  if (loading || needsRedirect) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Loading music sheet...</p>
      </div>
    );
  }

  return (
    <MusicEditorLayout
      form={
        <MusicForm
          title={title}
          abcContent={abcContent}
          onTitleChange={setTitle}
          onContentChange={setAbcContent}
          onSubmit={handleSubmit}
          onCancel={() => router.push("/")}
          onDelete={handleDelete}
          submitting={submitting}
          mode="edit"
          successMessage={successMessage}
          deleteDialogOpen={deleteDialogOpen}
          onDeleteDialogChange={setDeleteDialogOpen}
        />
      }
      preview={<MusicPreview contents={contents} disableSticky={deleteDialogOpen} />}
    />
  );
}
