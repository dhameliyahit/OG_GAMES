import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Button } from 'react-bootstrap';
import { BsList, BsController } from 'react-icons/bs';
import Sidebar from './Sidebar';

const AdminLayout = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="admin-shell">
      <div
        className={`admin-sidebar-backdrop ${mobileOpen ? 'show' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="admin-main-area">
        <header className="admin-mobile-bar">
          <div className="d-flex align-items-center gap-2">
            <BsController size={20} className="text-primary" />
            <span className="fw-bold">OG Gamz Admin</span>
          </div>
          <Button variant="outline-light" size="sm" onClick={() => setMobileOpen(true)} aria-label="Open Menu">
            <BsList size={18} />
          </Button>
        </header>

        <main className="flex-grow-1 p-3 p-md-4">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
