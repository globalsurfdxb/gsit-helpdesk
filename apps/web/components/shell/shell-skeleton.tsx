import { GsLogo, Skeleton, SkeletonRegion, TableSkeleton } from '@helpdesk/ui';

/** The signed-in frame (rail, top bar, page) in placeholder form, shown while the session is restored. */
export function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh">
      <div aria-hidden className="fixed inset-y-0 left-0 hidden w-[88px] flex-col items-center bg-linear-to-b from-rail to-rail-deep lg:flex">
        <div className="grid h-14 w-full place-items-center border-b border-white/7">
          <GsLogo tone="light" height={20} />
        </div>
        <div className="mt-4 space-y-5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="block size-[42px] rounded-lg bg-white/7" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col lg:ml-[88px]">
        <div aria-hidden className="flex h-14 items-center bg-linear-to-r from-[#131c3a] to-[#1a2756] px-4">
          <span className="h-3 w-28 rounded bg-white/12" />
          <span className="ml-auto size-9 rounded-md bg-white/10" />
        </div>
        <SkeletonRegion label="Loading your workspace" className="w-full px-4 pt-7 sm:px-6 2xl:px-8">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-2.5 h-3 w-72 max-w-full" />
          <div className="mt-6 overflow-hidden rounded-lg border border-line bg-surface shadow-card">
            <TableSkeleton label="Loading" columns={5} rows={7} />
          </div>
        </SkeletonRegion>
      </div>
    </div>
  );
}
