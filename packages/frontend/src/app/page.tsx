"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { api } from "@/lib/api";
import type { MusicSheetListItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import Link from "next/link";
import { Sparkline } from "@/components/sparkline";

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const [sheets, setSheets] = useState<MusicSheetListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setSheets([]);
      setLoading(false);
      return;
    }
    fetchSheets();
  }, [user, authLoading]);

  const fetchSheets = async () => {
    try {
      const data = await api.get("/music");
      setSheets(data);
    } catch (error) {
      console.error("Error fetching music sheets:", error);
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Loading music sheets...</p>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="p-8 space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold">Music Sheets</h1>
        {user && (
          <Link href="/music/add">
            <Button>Add New Sheet</Button>
          </Link>
        )}
      </div>

      {sheets.length === 0 ? (
        <p className="text-muted-foreground">No music sheets found.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Last Updated</TableHead>
              <TableHead className="text-right">Views 30d</TableHead>
              <TableHead className="text-right">Views total</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sheets.map((sheet) => (
              <TableRow key={sheet.id}>
                <TableCell className="font-medium whitespace-normal">{sheet.title}</TableCell>
                <TableCell>
                  {new Date(sheet.updatedAt).toLocaleDateString()}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-3">
                    <Sparkline
                      values={sheet.viewsDaily}
                      className="text-primary shrink-0"
                      title={`Daily views, last 30 days (max ${Math.max(...sheet.viewsDaily)}/day)`}
                    />
                    <span className="tabular-nums w-8">{sheet.views30}</span>
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{sheet.viewsTotal}</TableCell>
                <TableCell className="text-right space-x-2">
                  <Link href={`/music/view/${sheet.uuid}`}>
                    <Button variant="outline" size="sm">
                      View
                    </Button>
                  </Link>
                  {user && (
                    <Link href={`/music/edit/${sheet.uuid}`}>
                      <Button variant="outline" size="sm">
                        Edit
                      </Button>
                    </Link>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
