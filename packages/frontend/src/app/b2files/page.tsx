"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { AREAS, isAdmin } from "@/lib/permissions";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";

interface B2FileRecord {
  id: number;
  name: string;
  slug: string;
  publicUrl: string;
  notes: string | null;
  author: string | null;
  createdAt: string;
  downloads: { id: number }[];
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleString("sv-SE").slice(0, 16);
}

export default function B2FilesPage() {
  const { user, loading } = useRequireAuth(AREAS.FILES);
  // Admin sees everyone's files with authors; others only their own
  const admin = isAdmin(user);
  const [files, setFiles] = useState<B2FileRecord[]>([]);
  const [fetching, setFetching] = useState(true);
  const [editing, setEditing] = useState<{ id: number; name: string; notes: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchFiles = useCallback(async () => {
    setFetching(true);
    try {
      const data = await api.get(admin ? "/b2files?userId=all" : "/b2files");
      setFiles(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to fetch files");
    } finally {
      setFetching(false);
    }
  }, [admin]);

  useEffect(() => {
    if (user) fetchFiles();
  }, [user, fetchFiles]);

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/b2files/${id}`);
      setFiles((prev) => prev.filter((f) => f.id !== id));
      toast.success("File deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete file");
    }
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    setSavingEdit(true);
    try {
      const updated = await api.put(`/b2files/${editing.id}`, {
        name: editing.name,
        notes: editing.notes,
      });
      setFiles((prev) =>
        prev.map((f) => (f.id === editing.id ? { ...f, name: updated.name, notes: updated.notes } : f))
      );
      setEditing(null);
      toast.success("File updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update file");
    } finally {
      setSavingEdit(false);
    }
  };

  // Tracked link: the backend logs the download, then redirects to the B2 file
  const handleCopyLink = (slug: string) => {
    const apiUrl = process.env.API_URL || "http://localhost:3001";
    navigator.clipboard.writeText(`${apiUrl}/public/${encodeURIComponent(slug)}`);
    toast.success("Link copied");
  };

  if (loading || !user) return null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">B2 Files</h1>
        <Button asChild>
          <Link href="/b2files/add">Add File</Link>
        </Button>
      </div>

      {fetching ? (
        <p className="text-muted-foreground">Loading...</p>
      ) : (
        <div className="rounded-md border overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {admin && <TableHead>User</TableHead>}
                <TableHead>Name</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead>Downloads</TableHead>
                <TableHead>Uploaded</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {files.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={admin ? 6 : 5} className="text-center text-muted-foreground">
                    No files uploaded yet
                  </TableCell>
                </TableRow>
              ) : (
                files.map((file) => (
                  <TableRow key={file.id}>
                    {admin && <TableCell>{file.author}</TableCell>}
                    {editing?.id === file.id ? (
                      <>
                        <TableCell>
                          <Input
                            value={editing.name}
                            onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                            aria-label="Name"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            value={editing.notes}
                            onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                            aria-label="Notes"
                          />
                        </TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell className="font-medium">{file.name}</TableCell>
                        <TableCell className="text-muted-foreground">{file.notes || "-"}</TableCell>
                      </>
                    )}
                    <TableCell>{file.downloads?.length ?? 0}</TableCell>
                    <TableCell>{formatDate(file.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex gap-2 justify-end">
                        {editing?.id === file.id ? (
                          <>
                            <Button size="sm" onClick={handleSaveEdit} disabled={savingEdit || !editing.name.trim()}>
                              Save
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
                              Cancel
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEditing({ id: file.id, name: file.name, notes: file.notes || "" })}
                          >
                            Edit
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyLink(file.slug)}
                        >
                          Copy link
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="destructive" size="sm">
                              Delete
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete file?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will remove the record for &quot;{file.name}&quot;. The file
                                will remain in B2 storage.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDelete(file.id)}>
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
