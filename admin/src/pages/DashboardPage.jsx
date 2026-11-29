import React, { useState, useEffect } from 'react';
import { Row, Col, Card, Button } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BsController, BsCheckCircleFill, BsHourglassSplit, BsCollectionFill, BsPlusLg } from 'react-icons/bs';
import { getGames, getCategories } from '../services/api';

const DashboardPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    total: 0,
    published: 0,
    testing: 0,
    categories: 0
  });

  useEffect(() => {
    const loadStats = async () => {
      try {
        const [games, cats] = await Promise.all([getGames('all'), getCategories()]);
        setStats({
          total: games.length,
          published: games.filter(g => g.status === 'published').length,
          testing: games.filter(g => g.status === 'testing').length,
          categories: cats.length
        });
      } catch (e) {
        console.error('Failed to load dashboard stats:', e);
      }
    };
    loadStats();
  }, []);

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h3 className="fw-bold mb-1">Dashboard</h3>
          <p className="text-muted mb-0">Welcome back, <strong>{user?.email}</strong></p>
        </div>
        <Button variant="primary" onClick={() => navigate('/games')}>
          <BsPlusLg className="me-1" /> Manage Games
        </Button>
      </div>

      <Row className="g-3 mb-4">
        <Col xs={12} sm={6} md={3}>
          <Card className="dashboard-card p-3">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="text-muted small fw-semibold text-uppercase">Total Games</span>
                <h3 className="fw-bold my-1">{stats.total}</h3>
                <span className="small text-secondary">In catalog</span>
              </div>
              <div className="p-3 rounded-circle bg-primary text-white">
                <BsController size={22} />
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={12} sm={6} md={3}>
          <Card className="dashboard-card p-3">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="text-muted small fw-semibold text-uppercase">Live Games</span>
                <h3 className="fw-bold my-1 text-success">{stats.published}</h3>
                <span className="small text-success">Visible on site</span>
              </div>
              <div className="p-3 rounded-circle bg-success text-white">
                <BsCheckCircleFill size={22} />
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={12} sm={6} md={3}>
          <Card className="dashboard-card p-3">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="text-muted small fw-semibold text-uppercase">Needs Testing</span>
                <h3 className="fw-bold my-1 text-warning">{stats.testing}</h3>
                <span className="small text-secondary">Awaiting test</span>
              </div>
              <div className="p-3 rounded-circle bg-warning text-white">
                <BsHourglassSplit size={22} />
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={12} sm={6} md={3}>
          <Card className="dashboard-card p-3">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="text-muted small fw-semibold text-uppercase">Categories</span>
                <h3 className="fw-bold my-1">{stats.categories}</h3>
                <span className="small text-secondary">Active categories</span>
              </div>
              <div className="p-3 rounded-circle bg-dark text-white">
                <BsCollectionFill size={22} />
              </div>
            </div>
          </Card>
        </Col>
      </Row>

      <Card className="p-4 shadow-sm border-0">
        <h5 className="fw-bold mb-2">Publishing Workflow</h5>
        <ol className="text-muted mb-0 ps-3">
          <li className="mb-1">Go to <strong>Games</strong> and click <strong>Upload Game (.ZIP)</strong>.</li>
          <li className="mb-1">The system extracts the ZIP and verifies that <code>index.html</code> is present.</li>
          <li className="mb-1">Click <strong>Play / Test</strong> to test game controls, audio, and gameplay directly inside the admin.</li>
          <li>Click <strong>Publish</strong> to immediately make the game live on your portal!</li>
        </ol>
      </Card>
    </div>
  );
};

export default DashboardPage;
