import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Radio, ShieldCheck, User, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function Navbar() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    toast.info('Signed out successfully.');
    setMenuOpen(false);
    navigate('/');
  };

  const navClass = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      isActive
        ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
        : 'text-slate-300 hover:bg-navy-800 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-navy-700/70 bg-navy-950/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-lg">
          <BrandLogo />
        </Link>

        {/* Desktop navigation */}
        <nav className="hidden items-center gap-2 md:flex" aria-label="Main navigation">
          <NavLink to="/" end className={navClass}>
            Home
          </NavLink>
          <NavLink to="/match/demo" className={navClass}>
            <Radio className="h-3.5 w-3.5 text-emerald-400" />
            Match Centre
          </NavLink>
          {isAuthenticated && (
            <NavLink to="/profile" className={navClass}>
              <User className="h-3.5 w-3.5 text-sky-400" />
              Profile
            </NavLink>
          )}
          {isAdmin && (
            <NavLink to="/admin" className={navClass}>
              <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
              Admin Console
            </NavLink>
          )}
        </nav>

        {/* Desktop auth actions */}
        <div className="hidden items-center gap-3 md:flex">
          {isAuthenticated ? (
            <>
              <Link
                to="/profile"
                className="flex items-center gap-2 rounded-full border border-navy-700 bg-navy-900/90 px-3 py-1 text-xs transition hover:border-emerald-500/40"
              >
                <User className="h-3.5 w-3.5 text-emerald-400" />
                <span className="max-w-[120px] truncate font-semibold text-slate-100">{user.name}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    user.role === 'admin'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {user.role}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-navy-700 px-3 py-1.5 text-sm font-medium text-slate-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-200 transition hover:bg-navy-800 hover:text-white"
              >
                Sign In
              </Link>
              <Link
                to="/signup"
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-sm font-bold text-navy-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
              >
                Join Free
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-navy-700 text-slate-200 hover:bg-navy-800 md:hidden"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="border-t border-navy-700/70 bg-navy-950 px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1.5">
            <NavLink to="/" end className={navClass} onClick={() => setMenuOpen(false)}>
              Home
            </NavLink>
            <NavLink to="/match/demo" className={navClass} onClick={() => setMenuOpen(false)}>
              <Radio className="h-3.5 w-3.5 text-emerald-400" />
              Live Match Centre
            </NavLink>
            {isAuthenticated && (
              <NavLink to="/profile" className={navClass} onClick={() => setMenuOpen(false)}>
                <User className="h-3.5 w-3.5 text-sky-400" />
                My Profile
              </NavLink>
            )}
            {isAdmin && (
              <NavLink to="/admin" className={navClass} onClick={() => setMenuOpen(false)}>
                <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                Admin Console
              </NavLink>
            )}
            <div className="my-2 border-t border-navy-800" />
            {isAuthenticated ? (
              <div className="flex items-center justify-between px-2 py-1">
                <div className="flex items-center gap-2 text-sm text-slate-200">
                  <User className="h-4 w-4 text-emerald-400" />
                  <span className="font-semibold">{user.name}</span>
                  <span className="rounded bg-navy-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                    {user.role}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs font-semibold text-red-300"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg border border-navy-700 py-2 text-center text-sm font-medium text-slate-200"
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg bg-emerald-500 py-2 text-center text-sm font-bold text-navy-950"
                >
                  Join Free
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
