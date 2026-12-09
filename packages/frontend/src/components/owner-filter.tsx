"use client";

import type { UserDetail } from "@/lib/types";
import { ALL_OWNERS } from "@/hooks/use-owner-filter";

interface OwnerFilterProps {
  value: string;
  onChange: (value: string) => void;
  users: UserDetail[];
  currentUserId: number;
}

/** Admin dropdown: own records, everyone, or a specific user. */
export function OwnerFilter({ value, onChange, users, currentUserId }: OwnerFilterProps) {
  const others = users.filter((u) => u.id !== currentUserId);
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Show records of"
      className="h-9 rounded-md border bg-background px-2 text-sm"
    >
      <option value="">My records</option>
      <option value={ALL_OWNERS}>(all)</option>
      {others.map((u) => (
        <option key={u.id} value={String(u.id)}>
          {u.name || u.email}
        </option>
      ))}
    </select>
  );
}
