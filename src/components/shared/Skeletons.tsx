import type { ViewMode } from "../../types";

export function FileSkeleton({ view, count = 10 }: { view: ViewMode; count?: number }) {
  if (view === "list") {
    return (
      <div className="space-y-1 p-3">
        <div className="skeleton mb-2 h-7 w-full" />
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-2 py-1.5">
            <div className="skeleton h-6 w-6 !rounded-md" />
            <div className="skeleton h-3.5 w-52" />
            <div className="skeleton ml-auto h-3.5 w-28" />
            <div className="skeleton h-3.5 w-24" />
            <div className="skeleton h-3.5 w-16" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-1 p-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="p-2">
          <div className="skeleton h-[108px] w-full" />
          <div className="skeleton mt-3 h-3.5 w-3/4" />
          <div className="skeleton mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
