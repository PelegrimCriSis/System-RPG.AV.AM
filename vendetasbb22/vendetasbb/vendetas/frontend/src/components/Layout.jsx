import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import './layout.css';

function initials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || name[0].toUpperCase();
}

export default function Layout({ children, breadcrumb }) {
  const { user, logout } = useAuth();
  return (
    <div className="app-shell">
      <header className="app-nav">
        <Link to="/" className="app-nav__brand">
          <span className="app-nav__brand-word">vendetas</span><span className="app-nav__brand-word app-nav__brand-word--accent">bb</span>
        </Link>
        {breadcrumb && <div className="app-nav__breadcrumb">{breadcrumb}</div>}
        <div className="app-nav__spacer" />
        <div className="app-nav__user">
          <span className="app-nav__username">{user?.display_name}</span>
          <span className="avatar" aria-hidden="true">{initials(user?.display_name)}</span>
          <button className="btn btn-ghost" onClick={logout}>Sair</button>
        </div>
      </header>
      <main className="app-main fade-in">{children}</main>
    </div>
  );
}
