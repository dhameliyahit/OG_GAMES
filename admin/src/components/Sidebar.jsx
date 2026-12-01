import React from 'react';
import { Nav, Button } from 'react-bootstrap';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  BsGrid1X2Fill,
  BsCollectionPlayFill,
  BsTagsFill,
  BsCloudDownloadFill,
  BsBugFill,
  BsGearFill,
  BsBoxArrowRight,
} from 'react-icons/bs';

const Sidebar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside className="admin-sidebar d-flex flex-column p-3">
      <div className="mb-4 px-2">
        <h5 className="fw-bold text-white mb-0">OG Games</h5>
        <small className="text-secondary">Admin Panel</small>
      </div>

      <Nav className="flex-column mb-auto">
        <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <BsGrid1X2Fill /> Dashboard
        </NavLink>
        <NavLink to="/games" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <BsCollectionPlayFill /> Games
        </NavLink>
        <NavLink to="/categories" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <BsTagsFill /> Categories
        </NavLink>
        <NavLink to="/issues" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <BsBugFill /> Issues &amp; Health
        </NavLink>
        <NavLink to="/sources" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <BsCloudDownloadFill /> Game Sources
        </NavLink>
        <NavLink to="/settings" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          <BsGearFill /> Settings
        </NavLink>
      </Nav>

      <hr className="text-secondary my-3" />

      <div className="d-flex align-items-center justify-content-between px-2">
        <div className="text-truncate me-2">
          <small className="text-white d-block text-truncate">{user?.email}</small>
        </div>
        <Button variant="outline-light" size="sm" onClick={handleLogout} title="Logout">
          <BsBoxArrowRight />
        </Button>
      </div>
    </aside>
  );
};

export default Sidebar;
