import type { ReactNode } from "react";

export function CalendarControls({ children }: { children: ReactNode }) {
  return (
    <details className="group/controls px-4 pb-4 print:hidden">
      <summary className="mx-auto flex w-fit cursor-pointer list-none items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
        <span className="group-open/controls:hidden">Show controls</span>
        <span className="hidden group-open/controls:inline">Hide controls</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4 group-open/controls:rotate-180 motion-safe:transition-transform">
          <path d="m5 8 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="mx-auto mt-3 max-w-3xl space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        {children}
      </div>
    </details>
  );
}

export function Spinner({ large = false }: { large?: boolean }) {
  return (
    <span aria-hidden="true" className={`inline-block shrink-0 rounded-full border-blue-100 border-t-blue-600 border-r-sky-400 motion-safe:animate-spin ${large ? "size-10 border-4" : "size-4 border-2"}`} />
  );
}
