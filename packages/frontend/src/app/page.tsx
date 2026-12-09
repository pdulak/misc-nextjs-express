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
import { AREAS, canAccess } from "@/lib/permissions";
import { useOwnerFilter } from "@/hooks/use-owner-filter";
import { OwnerFilter } from "@/components/owner-filter";

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const musicAccess = canAccess(user, AREAS.MUSIC);
  const ownerFilter = useOwnerFilter(user);
  const { owner, ownerQuery, showAuthors, targetUserId } = ownerFilter;
  const [sheets, setSheets] = useState<MusicSheetListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user || !musicAccess) {
      setSheets([]);
      setLoading(false);
      return;
    }
    if (owner === null) return;
    const fetchSheets = async () => {
      try {
        setSheets(await api.get(ownerQuery ? `/music?${ownerQuery}` : "/music"));
      } catch (error) {
        console.error("Error fetching music sheets:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchSheets();
  }, [user, authLoading, musicAccess, owner, ownerQuery]);

  if (authLoading || loading) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  // Logged-in account without the music area: nothing to list (shared links still work)
  if (!musicAccess) {
    return (
      <div className="p-8 space-y-2">
        <h1 className="text-3xl font-bold">Welcome{user.name ? `, ${user.name}` : ""}</h1>
        <p className="text-muted-foreground">
          You can open links shared with you and manage your profile.
        </p>
      </div>
    );
  }

  return (
    <div className="p-8 space-y-6">
      <div className="flex justify-between items-center gap-2">
        <h1 className="text-3xl font-bold">Music Sheets</h1>
        <div className="flex items-center gap-2">
          {ownerFilter.admin && owner !== null && (
            <OwnerFilter
              value={owner}
              onChange={ownerFilter.setOwner}
              users={ownerFilter.users}
              currentUserId={user.id}
            />
          )}
          <Link href={targetUserId ? `/music/add?userId=${targetUserId}` : "/music/add"}>
            <Button>Add New Sheet</Button>
          </Link>
        </div>
      </div>

      {sheets.length === 0 ? (
        <p className="text-muted-foreground">No music sheets found.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              {showAuthors && <TableHead>User</TableHead>}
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
                {showAuthors && <TableCell>{sheet.author}</TableCell>}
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
                  <Link href={`/music/edit/${sheet.uuid}`}>
                    <Button variant="outline" size="sm">
                      Edit
                    </Button>
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
