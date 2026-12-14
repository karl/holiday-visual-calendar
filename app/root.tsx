import {
  useLocation,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "@remix-run/react";
import type { LinksFunction } from "@remix-run/node";
import { Analytics } from "@vercel/analytics/react";
import stylesheet from "~/tailwind.css?url";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: stylesheet },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const privatePage = pathname.startsWith("/c/") || pathname.startsWith("/invite");
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=0.3" />
        <meta name="referrer" content="no-referrer" />
        {privatePage && <meta name="robots" content="noindex,nofollow,noarchive" />}
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
        {!privatePage && <Analytics />}
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}
