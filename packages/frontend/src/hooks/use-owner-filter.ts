"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { User, UserDetail } from "@/lib/types";
import { isAdmin } from "@/lib/permissions";

export const ALL_OWNERS = "all";

/**
 * Admin-only owner selection for list pages ("" = own records, "all", or a user id),
 * kept in the ?userId= query param so reloads and "Add" links keep the choice.
 * For non-admins it is inert: lists always show the user's own records.
 */
export function useOwnerFilter(user: User | null, defaultOwner = "") {
  const admin = isAdmin(user);
  // Read once on the client; null during server render (pages wait for auth anyway)
  const [owner, setOwnerState] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : (new URLSearchParams(window.location.search).get("userId") ?? defaultOwner)
  );
  const [users, setUsers] = useState<UserDetail[]>([]);

  useEffect(() => {
    if (admin) api.get("/users").then(setUsers).catch(() => {});
  }, [admin]);

  const setOwner = (value: string) => {
    setOwnerState(value);
    const url = new URL(window.location.href);
    if (value) url.searchParams.set("userId", value);
    else url.searchParams.delete("userId");
    window.history.replaceState(null, "", url);
  };

  const effectiveOwner = admin ? owner : "";
  return {
    admin,
    /** null only during server render - wait before fetching */
    owner: effectiveOwner,
    setOwner,
    users,
    /** "userId=..." for list API calls, or "" */
    ownerQuery: effectiveOwner ? `userId=${encodeURIComponent(effectiveOwner)}` : "",
    /** Specific other user selected - new records go to them */
    targetUserId: effectiveOwner && effectiveOwner !== ALL_OWNERS ? Number(effectiveOwner) : null,
    showAuthors: admin && effectiveOwner === ALL_OWNERS,
  };
}

/** ?userId= from the current URL (used by "add" pages to create records for another user). */
export function targetUserIdFromUrl(): number | undefined {
  const id = Number(new URLSearchParams(window.location.search).get("userId"));
  return Number.isInteger(id) && id > 0 ? id : undefined;
}
