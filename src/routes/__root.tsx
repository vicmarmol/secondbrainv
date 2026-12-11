import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { SessionLoading } from '@/components/session-loading';
import { supabase } from "@/integrations/supabase/client";
import { clearInvitationNotice, getInvitationNotice, getServerInvitationNotice, subscribeInvitationNotice } from '@/services/registration';

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-full border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Second Brain" },
      { name: "description", content: "Tu conocimiento personal, conectado." },
      { property: "og:title", content: "Second Brain" },
      { property: "og:description", content: "Tu conocimiento personal, conectado." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap" },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const routePending = useRouterState({ select: state => state.isLoading || state.status === 'pending' });
  useEffect(() => {
    let active = true;
    let revision = 0;
    async function settleSession(initial = false) {
      const current = ++revision;
      setCheckingSession(true);
      try {
        if (initial) await supabase.auth.getSession();
        await router.invalidate({ sync: true });
      } catch {
        // Route guards retain ownership of auth redirects and route errors.
      } finally {
        if (active && current === revision) setCheckingSession(false);
      }
    }
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      if (event === 'SIGNED_OUT') clearInvitationNotice();
      setCheckingSession(true);
      // Do not await auth/route work inside the auth callback's session lock.
      queueMicrotask(() => { if (active) void settleSession(); });
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    void settleSession(true);
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [router, queryClient]);

  const loading = checkingSession || routePending;
  return (
    <QueryClientProvider client={queryClient}>
      {loading && <SessionLoading />}
      {/* Keep SSR content and route resolution mounted, but never visible before session resolution. */}
      <div className="session-content" hidden={loading} inert={loading}>
        <InvitationNotice />
        <Outlet />
        <Toaster />
      </div>
    </QueryClientProvider>
  );
}

function InvitationNotice() {
 const failed = useSyncExternalStore(subscribeInvitationNotice, getInvitationNotice, getServerInvitationNotice);
 const waiting = useRouterState({ select: state => state.location.pathname === '/aprobacion' });
 return failed && waiting ? <div role="alert" className="border-b border-border bg-warning-surface px-6 py-4 text-center text-sm text-foreground">El código no era válido. Puedes volver a intentarlo o esperar a que aprobemos tu acceso.</div> : null;
}
