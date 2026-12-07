import React, { useState, useEffect } from 'react';
import { Nav, Button, Badge } from 'react-bootstrap';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  BsGrid1X2Fill,
  BsCollectionPlayFill,
  BsTagsFill,
  BsCloudDownloadFill,
  BsBugFill,
  BsGearFill,
  BsBoxArrowRight,
  BsChevronLeft,
  BsChevronRight,
  BsBoxArrowUpRight,
  BsController,
  BsXLg,
} from 'react-icons/bs';
import { getGames, getIssues, getContactMessages } from '../services/api';

const Sidebar = ({ collapsed = false, onToggleCollapse, mobileOpen = false, onCloseMobile }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [counts, setCounts] = useState({ testing: 0, openIssues: 0, unreadInbox: 0 });

  useEffect(() => {
    let active = true;
    const loadCounts = async () => {
      try {
        const [gamesRes, issuesRes, contactRes] = await Promise.allSettled([
          getGames('all'),
          getIssues({ status: 'open' }),
          getContactMessages(),
        ]);
        if (!active) return;

        const gamesList = gamesRes.status === 'fulfilled' ? gamesRes.value : [];
        const openIssues = issuesRes.status === 'fulfilled' ? (issuesRes.value?.summary?.open || 0) : 0;
        const unreadInbox = contactRes.status === 'fulfilled' ? (contactRes.value?.unread || 0) : 0;

        setCounts({
          testing: gamesList.filter((g) => g.status === 'testing').length,
          openIssues,
          unreadInbox,
        });
      } catch {
        // silent sidebar badge refresh
      }
    };
    loadCounts();
    return () => { active = false; };
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleNavClick = () => {
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <aside className={`admin-sidebar d-flex flex-column p-3 ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      <div className="d-flex align-items-center justify-content-between mb-4 px-1">
        <div className="d-flex align-items-center gap-2 overflow-hidden">
          <div className="bg-primary rounded-3 p-2 d-flex align-items-center justify-content-center flex-shrink-0">
            <BsController size={18} className="text-white" />
          </div>
          <div className="sidebar-brand-copy">
            <h5 className="fw-bold text-white mb-0 lh-1">OG Gamz</h5>
            <small className="text-secondary" style={{ fontSize: '11px' }}>Admin Studio</small>
          </div>
        </div>

        <Button
          variant="outline-secondary"
          size="sm"
          className="d-none d-lg-inline-flex border-0 text-secondary p-1"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <BsChevronRight /> : <BsChevronLeft />}
        </Button>

        <Button
          variant="outline-secondary"
          size="sm"
          className="d-lg-none border-0 text-white p-1"
          onClick={onCloseMobile}
          title="Close menu"
        >
          <BsXLg />
        </Button>
      </div>

      <Nav className="flex-column mb-auto">
        <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleNavClick}>
          <BsGrid1X2Fill className="flex-shrink-0" />
          <span className="nav-link-text flex-grow-1">Dashboard</span>
        </NavLink>

        <NavLink to="/games" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleNavClick}>
          <BsCollectionPlayFill className="flex-shrink-0" />
          <span className="nav-link-text flex-grow-1">Games</span>
          {counts.testing > 0 && (
            <Badge bg="warning" text="dark" pill className="nav-pill-badge" title="Games waiting in testing">
              {counts.testing}
            </Badge>
          )}
        </NavLink>

        <NavLink to="/categories" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleNavClick}>
          <BsTagsFill className="flex-shrink-0" />
          <span className="nav-link-text flex-grow-1">Categories</span>
        </NavLink>

        <NavLink to="/issues" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleNavClick}>
          <BsBugFill className="flex-shrink-0" />
          <span className="nav-link-text flex-grow-1">Issues &amp; Health</span>
          {counts.openIssues > 0 && (
            <Badge bg="danger" pill className="nav-pill-badge" title="Open game issues">
              {counts.openIssues}
            </Badge>
          )}
        </NavLink>

        <NavLink to="/sources" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleNavClick}>
          <BsCloudDownloadFill className="flex-shrink-0" />
          <span className="nav-link-text flex-grow-1">Game Sources</span>
        </NavLink>

        <NavLink to="/settings" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} onClick={handleNavClick}>
          <BsGearFill className="flex-shrink-0" />
          <span className="nav-link-text flex-grow-1">Settings &amp; Inbox</span>
          {counts.unreadInbox > 0 && (
            <Badge bg="info" text="dark" pill className="nav-pill-badge" title="Unread contact inquiries">
              {counts.unreadInbox}
            </Badge>
          )}
        </NavLink>
      </Nav>

      <div className="mt-3 pt-3 border-top border-secondary border-opacity-25 d-grid gap-2">
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="btn btn-outline-light btn-sm d-flex align-items-center justify-content-center gap-2 text-decoration-none"
          title="Open Live Portal"
        >
          <BsBoxArrowUpRight />
          <span className="nav-link-text">Live Portal</span>
        </a>

        <div className="d-flex align-items-center justify-content-between px-1 pt-1">
          <div className="text-truncate me-2 sidebar-user-email">
            <small className="text-light d-block text-truncate" style={{ fontSize: '12px' }}>{user?.email}</small>
          </div>
          <Button variant="outline-danger" size="sm" onClick={handleLogout} title="Logout" className="flex-shrink-0">
            <BsBoxArrowRight />
          </Button>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
