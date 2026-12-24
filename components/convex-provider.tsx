"use client";

import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";

const authApi = {
  refreshSession: api.auth.refreshSession,
  signOut: api.auth.signOut,
  isAuthenticated: api.auth.isAuthenticated,
};

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const url = process.env.NEXT_PUBLIC_CONVEX_URL;
    return url ? new ConvexReactClient(url) : null;
  });

  if (!client) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <div className="elevated w-full max-w-lg rounded-3xl p-8">
          <h1 className="text-xl font-medium tracking-tight">Orbit isn&apos;t set up yet</h1>
          <p className="mt-2 text-sm text-muted">
            This server has no backend address. Set <code>NEXT_PUBLIC_CONVEX_URL</code> as the
            README describes, then restart it.
          </p>
        </div>
      </main>
    );
  }

  return (
    // Several of our own links carry `?code=`, so nothing may read it by itself.
    <ConvexAuthProvider client={client} api={authApi} ambientSignIns={NO_AMBIENT_SIGN_INS}>
      {children}
    </ConvexAuthProvider>
  );
}

const NO_AMBIENT_SIGN_INS: [] = [];
