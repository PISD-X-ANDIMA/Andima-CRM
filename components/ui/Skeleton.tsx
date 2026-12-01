export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-slate-200/70 ${className}`} />;
}

const WIDTHS = [70, 55, 65, 45, 40];

/** Reusable page header skeleton so static headings don't appear before data loads. */
export function PageHeaderSkeleton({
  titleWidth = "w-64",
  subtitleWidth = "w-96 max-w-full",
}: {
  titleWidth?: string;
  subtitleWidth?: string;
}) {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      <Skeleton className={`h-8 sm:h-9 ${titleWidth}`} />
      <Skeleton className={`h-4 ${subtitleWidth}`} />
    </div>
  );
}

/** Skeleton untuk baris <thead> tabel saat memuat. */
export function TableHeaderSkeleton({ columns = 5 }: { columns?: number }) {
  return (
    <thead className="border-b border-slate-200/80 bg-[#F5F7FF]" aria-hidden="true">
      <tr>
        {Array.from({ length: columns }).map((_, col) => (
          <th key={col} className="px-5 py-4">
            <div
              className="h-3.5 animate-pulse rounded bg-slate-200/80"
              style={{ width: `${WIDTHS[col % WIDTHS.length]}%`, animationDelay: `${col * 40}ms` }}
            />
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** Skeleton untuk bar pagination di bawah tabel saat memuat. */
export function PaginationSkeleton() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2" aria-hidden="true">
      <div className="flex items-center gap-3">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-8 w-24 rounded-lg" />
      </div>
      <div className="flex items-center gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-8 w-8 rounded-full" />
        ))}
      </div>
    </div>
  );
}

/** Isi <tbody> saat tabel memuat. */
export function TableSkeleton({ rows = 5, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, row) => (
        <tr key={row} className="border-b border-slate-100" aria-hidden="true">
          {Array.from({ length: columns }).map((_, col) => (
            <td key={col} className="px-6 py-4">
              <div
                className="mx-auto h-4 animate-pulse rounded bg-slate-200/70"
                style={{ width: `${WIDTHS[col % WIDTHS.length]}%`, animationDelay: `${row * 80 + col * 40}ms` }}
              />
            </td>
          ))}
        </tr>
      ))}
      <tr>
        <td colSpan={columns} className="sr-only">
          Memuat data...
        </td>
      </tr>
    </>
  );
}

/** Kerangka halaman penuh (header + KPI + tabel) saat cek role / fetch awal. */
export function DashboardSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-6" aria-busy="true">
      <PageHeaderSkeleton />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-100" style={{ animationDelay: `${i * 80}ms` }} />
        ))}
      </div>
      <div className="rounded-xl border border-slate-200 p-4">
        <Skeleton className="mb-4 h-8 w-48" />
        <div className="space-y-3">
          {Array.from({ length: rows }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Kerangka halaman tabel (Company List, Record Conversation, Task, Field Agent Management). */
export function TablePageSkeleton({
  rows = 5,
  columns = 5,
  filters = 2,
  hasAction = false,
  hasToolbarAction = false,
}: {
  rows?: number;
  columns?: number;
  filters?: number;
  hasAction?: boolean;
  hasToolbarAction?: boolean;
}) {
  return (
    <div className="w-full pb-12" aria-busy="true">
      {/* Header Title & Subtitle */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-64 max-w-full rounded-lg" />
          <Skeleton className="h-3.5 w-80 max-w-full rounded-md" />
        </div>
        {hasAction && <Skeleton className="h-10 w-36 rounded-xl" />}
      </div>

      {/* Search & Filter Bar */}
      <div className="mb-6 flex flex-wrap md:flex-nowrap items-center gap-2 sm:gap-3 rounded-2xl border border-slate-200/90 bg-white p-2.5 sm:p-3 sm:px-4 shadow-2xs">
        <Skeleton className="h-10 w-full md:w-auto md:flex-1 rounded-xl" />
        <div className="flex w-full md:w-auto items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {Array.from({ length: filters }).map((_, idx) => (
              <Skeleton key={idx} className="h-10 w-24 sm:w-28 rounded-xl shrink-0" />
            ))}
          </div>
          {hasToolbarAction && <Skeleton className="h-10 w-24 sm:w-40 rounded-xl shrink-0" />}
        </div>
      </div>

      {/* Table Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-[#F5F7FF] shadow-xs">
        <div className="overflow-x-auto">
          <div className="min-w-[720px]">
            <div className="grid gap-4 border-b border-slate-200/80 bg-[#F5F7FF] px-6 py-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
              {Array.from({ length: columns }).map((_, col) => (
                <Skeleton key={col} className="mx-auto h-4 w-20 rounded" />
              ))}
            </div>
            <div className="divide-y divide-slate-100 bg-white">
              {Array.from({ length: rows }).map((_, row) => (
                <div
                  key={row}
                  className="grid items-center gap-4 px-6 py-4"
                  style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: columns }).map((_, col) => (
                    <div
                      key={col}
                      className="mx-auto h-4 animate-pulse rounded bg-slate-200/70"
                      style={{ width: `${WIDTHS[col % WIDTHS.length]}%`, animationDelay: `${row * 70 + col * 35}ms` }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 bg-white px-6 py-3">
          <Skeleton className="h-4 w-52 rounded" />
          <Skeleton className="h-8 w-44 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/** Kerangka halaman kalender (Meeting Schedule). */
export function CalendarPageSkeleton() {
  return (
    <div className="w-full space-y-6 pb-12" aria-busy="true">
      {/* Header Title & Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-52 rounded-lg" />
          <Skeleton className="h-4 w-72 max-w-full rounded-md" />
        </div>
        <Skeleton className="h-11 w-40 rounded-xl" />
      </div>

      {/* Calendar Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-20 rounded-xl" />
          <Skeleton className="h-9 w-20 rounded-xl" />
          <Skeleton className="h-9 w-44 rounded-xl" />
        </div>
        <Skeleton className="h-9 w-48 rounded-xl" />
      </div>

      {/* Calendar Grid */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="grid grid-cols-6 border-b border-slate-200 bg-[#F5F7FF] px-4 py-3 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="mx-auto h-5 w-16 rounded" />
          ))}
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 7 }).map((_, row) => (
            <div key={row} className="grid grid-cols-6 gap-3 px-4 py-4">
              <Skeleton className="h-4 w-14 rounded" />
              {Array.from({ length: 5 }).map((_, col) => (
                <Skeleton key={col} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
