import React from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from '../components/Navbar';

export function MainLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="mt-12 border-t border-navy-800/80 bg-navy-950/60 py-6 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <span>
            <strong className="text-slate-300">Krikbuzz Live</strong> — Real-Time Cricket Match Centre
          </span>
          <span>Native WebSockets · MySQL Transactions · Grounded AI · Zero Missed Deliveries</span>
        </div>
      </footer>
    </div>
  );
}
