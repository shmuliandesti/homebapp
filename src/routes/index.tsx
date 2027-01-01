import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

// Home Base is the original plain-JavaScript app in public/ (js/app.js and styles.css). This page
// is its index.html: it puts the same markup on screen and starts the original code, which then
// draws everything inside #app itself and moves between screens with #/… links.
const BUILD = "warm-hearth-31";
const BOOT_HTML =
  '<div class="boot"><div class="logo-mark" aria-hidden="true">🏡</div><p>Loading Home Base…</p></div>';

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Home Base — our family, organized" },
      {
        name: "description",
        content:
          "Home Base: family calendar, chores, meals, groceries and budget in one calm place.",
      },
      { property: "og:title", content: "Home Base — our family, organized" },
      {
        property: "og:description",
        content: "Family calendar, chores, meals, groceries and budget in one calm place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest?v=3" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Lora:wght@500;600&family=Nunito:wght@400..800&display=swap",
      },
      { rel: "stylesheet", href: `/styles.css?v=${BUILD}` },
    ],
  }),
  component: Index,
});

function Index() {
  useEffect(() => {
    if (document.querySelector("script[data-home-base]")) return;
    const script = document.createElement("script");
    script.type = "module";
    script.src = `/js/app.js?v=${BUILD}`;
    script.dataset["homeBase"] = "1";
    document.body.appendChild(script);
  }, []);

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      {/* The original code owns everything inside #app; React never re-renders it. */}
      <div
        id="app"
        aria-live="polite"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: BOOT_HTML }}
      />
      <noscript>Home Base needs JavaScript turned on.</noscript>
    </>
  );
}
