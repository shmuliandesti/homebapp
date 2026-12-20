import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type CSSProperties, type ReactNode } from "react";

import { reportLovableError } from "../lib/lovable-error-reporting";

// Home Base brings its own stylesheet (public/styles.css, loaded by the home route), so these two
// fallback screens are styled inline and nothing else is loaded on top of the original look.
const screen: CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
  textAlign: "center",
  fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  background: "#FBF7F8",
  color: "#2B2530",
};
const button: CSSProperties = {
  display: "inline-block",
  marginTop: 20,
  padding: "10px 18px",
  borderRadius: 12,
  border: "1px solid #D9CCD3",
  background: "#FFFFFF",
  color: "inherit",
  font: "inherit",
  textDecoration: "none",
  cursor: "pointer",
};

function NotFoundComponent() {
  return (
    <div style={screen}>
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: 28, margin: 0 }}>Page not found</h1>
        <p style={{ marginTop: 8 }}>That page isn't part of Home Base.</p>
        <a href="/" style={button}>
          Back to Home Base
        </a>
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
    <div style={screen}>
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>This page didn't load</h1>
        <p style={{ marginTop: 8 }}>Something went wrong. Try again in a moment.</p>
        <button
          type="button"
          style={button}
          onClick={() => {
            router.invalidate();
            reset();
          }}
        >
          Try again
        </button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Home Base" },
      {
        name: "description",
        content: "Family calendar, chores, meals, groceries and budget in one calm place.",
      },
      { name: "theme-color", content: "#FFFFFF" },
      { property: "og:title", content: "Home Base" },
      {
        property: "og:description",
        content: "Family calendar, chores, meals, groceries and budget in one calm place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "icon", href: "/icon-v4.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/icon-v4-192.png", type: "image/png", sizes: "192x192" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon-v4.png", sizes: "180x180" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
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

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
