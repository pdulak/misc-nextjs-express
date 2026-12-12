"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";
import { AREAS, canAccess } from "@/lib/permissions";

export function Navbar() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  // Sheet music on a phone: visitors get the whole screen for the score.
  // Also hidden while auth loads, so the menu doesn't flash and then vanish.
  const hideOnMobile = !user && pathname.startsWith("/music/view/");

  const handleLogout = async () => {
    await logout();
  };

  return (
    <nav className={`border-b bg-background ${hideOnMobile ? "hidden sm:block" : ""}`}>
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <div className="flex items-center gap-4">
          <Link href="/" className="font-semibold">
            Home
          </Link>
        </div>

        {!loading && (
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/investment">Investment</Link>
                </Button>
                {user.permissions.includes("admin") && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm">
                        Admin
                        <ChevronDown className="ml-1 h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <Link href="/admin/users">Users</Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/admin/features">Site Features</Link>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                {canAccess(user, AREAS.BLOOD_PRESSURE) && (
                  <Button variant="ghost" size="sm" asChild>
                    <Link href="/blood-pressure">Blood Pressure</Link>
                  </Button>
                )}
                {canAccess(user, AREAS.FILES) && (
                  <Button variant="ghost" size="sm" asChild>
                    <Link href="/b2files">B2 Files</Link>
                  </Button>
                )}
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/profile">Profile</Link>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogout}
                >
                  Logout
                </Button>
              </>
            ) : (
              <Button variant="ghost" size="sm" asChild>
                <Link href="/login">Login</Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
