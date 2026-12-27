import { createFileRoute } from "@tanstack/react-router";
import type { CSSProperties } from "react";

// Home Base's privacy policy. Styled inline like the fallback screens: the app's own stylesheet
// belongs to the home page only.
const page: CSSProperties = {
  minHeight: "100vh",
  background: "#FAF7F2",
  color: "#293D36",
  fontFamily: "Nunito, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  lineHeight: 1.6,
  padding: "32px 20px 64px",
};
const wrap: CSSProperties = { maxWidth: 720, margin: "0 auto" };
const h1: CSSProperties = { fontFamily: "Lora, Georgia, serif", fontSize: 32, margin: "0 0 4px" };
const h2: CSSProperties = { fontFamily: "Lora, Georgia, serif", fontSize: 21, margin: "32px 0 8px" };
const link: CSSProperties = { color: "#4D6653", fontWeight: 700 };

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy policy — Home Base" },
      {
        name: "description",
        content: "What Home Base stores, what the Brain Dump assistant sends to AI, and how to withdraw your permission.",
      },
      { property: "og:title", content: "Privacy policy — Home Base" },
      {
        property: "og:description",
        content: "What Home Base stores, what the Brain Dump assistant sends to AI, and how to withdraw your permission.",
      },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Lora:wght@500;600&family=Nunito:wght@400..800&display=swap",
      },
    ],
  }),
  component: Privacy,
});

function Privacy() {
  return (
    <main style={page}>
      <div style={wrap}>
        <p style={{ margin: 0 }}>
          <a href="/" style={link}>
            ← Back to Home Base
          </a>
        </p>
        <h1 style={{ ...h1, marginTop: 16 }}>Privacy policy</h1>
        <p style={{ margin: 0, color: "#5F6B62" }}>Last updated December 24, 2026</p>

        <h2 style={h2}>Your family's information</h2>
        <p>
          Everything you put into Home Base (calendar, lists, to-dos, chores, stars, meals, holidays, saved
          places, people and the babysitter guide) is saved in your browser. When family sync is on, it is
          locked with a key made from your family passcode before it leaves your device. Our server stores
          only that locked copy and cannot read it. The passcode itself is never sent to us.
        </p>

        <h2 style={h2}>Brain Dump, the assistant</h2>
        <p>
          Brain Dump uses AI, and it only works after you agree on the Brain Dump page. Each time you talk
          or type to it, Home Base sends:
        </p>
        <ul>
          <li>your voice recording, your typed words, or a picture you choose to add;</li>
          <li>
            the family information needed to answer: your calendar, lists, to-dos, chores, routines, stars,
            rewards, meals, leftovers, holidays, saved places, people's names and birthdays, the babysitter
            guide, and the budget amounts you entered;
          </li>
          <li>the recent messages of your conversation, so follow-ups make sense.</li>
        </ul>
        <p>
          <strong>Organize on a list</strong> uses the same permission. When you tap it, Home Base sends only
          the names of the items on that list, so they can be grouped into categories.
        </p>
        <p>
          <strong>Who receives it:</strong> OpenAI's AI models, reached through Lovable's AI service.
          OpenAI turns speech into text and writes the answer and the suggested changes.
        </p>
        <p>
          <strong>Why:</strong> only to answer you and to prepare suggestions that you review before anything
          is saved.
        </p>
        <p>
          <strong>Never sent:</strong> your family passcode, the access token of a connected budget app, or
          babysitter sharing links.
        </p>
        <p>
          Home Base does not keep your recordings, your words or this information on its server. The
          conversation is saved only in the browser you used. How long OpenAI or Lovable keep what they
          receive is described in their own policies; we have not verified it here.
        </p>
        <p>
          <strong>Withdrawing:</strong> open Settings, then About Home Base, and choose "Brain Dump
          permission". This deletes the conversation saved on that device, and nothing more is sent until
          you agree again. On a child's device, Brain Dump is limited to that child's chores, routines and
          stars.
        </p>

        <h2 style={h2}>Reminders and notifications</h2>
        <p>
          If you turn on notifications, your browser gives us an address for sending them to your device,
          through your browser maker's notification service (Google, Apple, Mozilla or Microsoft). We store
          that address and the time each reminder is due. The wording of a reminder is stored locked with
          your family key and is unlocked only on your device. You can turn notifications off in your
          browser's settings for this site.
        </p>

        <h2 style={h2}>Other services Home Base contacts</h2>
        <ul>
          <li>
            <strong>Hebcal</strong> (Jewish features only): your ZIP code and dates, for Shabbos times,
            holidays and zmanim.
          </li>
          <li>
            <strong>OpenStreetMap services</strong>: your ZIP code or approximate location, for nearby
            stores and family activities.
          </li>
          <li>
            <strong>Your budget app</strong> (YNAB or another you connect): your access token goes from your
            browser straight to that app and nowhere else.
          </li>
          <li>
            <strong>Store websites</strong>: when you shop a list, the store's site opens in a new tab with
            the item you are looking for.
          </li>
          <li>
            <strong>Google Fonts</strong>: your browser downloads the fonts from Google, which sees your IP
            address.
          </li>
        </ul>

        <h2 style={h2}>Visit statistics</h2>
        <p>
          Home Base is hosted by Lovable, which counts visits for us. This uses no cookies, stores nothing
          on your device, doesn't keep IP addresses and doesn't identify visitors. Lovable collects this
          data for us.{" "}
          <a href="https://lovable.dev/privacy" style={link} rel="noopener">
            Lovable's privacy policy
          </a>{" "}
          explains how it handles it.
        </p>
        <p>
          It records the pages visited, where visitors came from, their country, browser, operating system
          and device type, how long they stay, how fast pages load, errors, and which buttons and links are
          clicked. Detailed data is kept for 90 days and daily summaries for a year.
        </p>
        <p>
          We record clicks and other actions for every visitor, unless your browser sends a Global Privacy
          Control signal. We count basic visit statistics for every visitor: pages visited, time on page,
          page speed and errors. This uses no cookies and doesn't identify you.
        </p>
        <p>
          Our hosting provider sets one strictly necessary cookie. It makes sure every page you load comes
          from the same version of the site. It holds no information about you and expires within 7 days.
        </p>

        <h2 style={h2}>Stored in your browser</h2>
        <p>
          Home Base keeps your family's information, your device preferences, the Brain Dump conversation
          and, if you connect one, your budget app's token in this browser's storage. Clearing the site's
          data in your browser removes them from that device.
        </p>
      </div>
    </main>
  );
}
