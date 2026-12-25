import React from 'react';

export function SkeletonBlock({ className = '' }) {
  return <div className={`animate-pulse rounded-lg bg-navy-800/80 ${className}`} />;
}

export function MatchCentreSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      <div className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex justify-between">
          <SkeletonBlock className="h-5 w-48" />
          <SkeletonBlock className="h-6 w-28 rounded-full" />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <SkeletonBlock className="h-20 w-full" />
          <SkeletonBlock className="h-20 w-full" />
          <SkeletonBlock className="h-20 w-full" />
        </div>
        <div className="flex gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-8 w-8 rounded-full" />
          ))}
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          <SkeletonBlock className="h-96 w-full rounded-2xl" />
        </div>
        <div className="lg:col-span-4 space-y-4">
          <SkeletonBlock className="h-60 w-full rounded-2xl" />
          <SkeletonBlock className="h-60 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
