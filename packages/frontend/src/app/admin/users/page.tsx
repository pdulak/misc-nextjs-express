"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { api } from "@/lib/api";
import type { UserDetail, PermissionItem } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function UsersPage() {
  const { user, loading } = useRequireAuth("admin");
  const [users, setUsers] = useState<UserDetail[]>([]);
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPermissions, setNewPermissions] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const loadUsers = () => api.get("/users").then(setUsers).catch(() => {});

  useEffect(() => {
    if (user) {
      loadUsers();
      api.get("/users/permissions").then(setPermissions).catch(() => {});
    }
  }, [user]);

  const toggleNewPermission = (code: string) =>
    setNewPermissions((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.post("/users", { email: newEmail, name: newName, permissionCodes: newPermissions });
      toast.success(`User ${newEmail} added`);
      setNewEmail("");
      setNewName("");
      setNewPermissions([]);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add user");
    } finally {
      setCreating(false);
    }
  };

  if (loading || !user) return null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Users</h1>

      <Card>
        <CardHeader>
          <CardTitle>Add user</CardTitle>
          <CardDescription>
            The person can then sign in with Google using this email. A password can be set
            afterwards on the user&apos;s page. Every account gets the &quot;User&quot; permission.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-email">Email</Label>
                <Input
                  id="new-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="new-name">Name</Label>
                <Input id="new-name" value={newName} onChange={(e) => setNewName(e.target.value)} />
              </div>
            </div>
            <div className="flex flex-wrap gap-4">
              {permissions
                .filter((p) => p.code !== "user")
                .map((perm) => (
                  <div key={perm.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`new-perm-${perm.code}`}
                      checked={newPermissions.includes(perm.code)}
                      onCheckedChange={() => toggleNewPermission(perm.code)}
                    />
                    <Label htmlFor={`new-perm-${perm.code}`}>{perm.name}</Label>
                  </div>
                ))}
            </div>
            <Button type="submit" disabled={creating} className="self-start">
              {creating ? "Adding..." : "Add user"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Permissions</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((u) => (
            <TableRow key={u.id}>
              <TableCell>{u.name}</TableCell>
              <TableCell>{u.email}</TableCell>
              <TableCell>
                <Badge variant={u.is_active ? "default" : "secondary"}>
                  {u.is_active ? "Active" : "Inactive"}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  {u.permissions.map((p) => (
                    <Badge key={p} variant="outline">
                      {p}
                    </Badge>
                  ))}
                </div>
              </TableCell>
              <TableCell>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/admin/users/${u.id}`}>Edit</Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
