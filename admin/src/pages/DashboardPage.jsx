import React, { useState, useEffect } from 'react';
import { Row, Col, Card, Button, Table, Badge, ProgressBar, Spinner } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  BsController,
  BsCheckCircleFill,
  BsHourglassSplit,
  BsCollectionFill,
  BsPlusLg,
  BsHandThumbsUpFill,
  BsPlayCircleFill,
  BsBoxArrowUpRight,
  BsCloudDownloadFill,
  BsGearFill,
  BsBugFill,
} from 'react-icons/bs';
import {
  getGames,
  getCategories,
  getSiteSettings,
  getIssues,
  getBackendUrl,
} from '../services/api';

const DashboardPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [games, setGames] = useState([]);
  const [categories, setCategories] = useState([]);
  const [siteSettings, setSiteSettings] = useState({});
  const [openIssuesCount, setOpenIssuesCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadStats = async () => {
      try {
        setLoading(true);
        const [gamesData, catsData, settingsRes, issuesRes] = await Promise.all([
          getGames('all'),
          getCategories(),
          getSiteSettings().catch(() => ({ settings: {} })),
          getIssues({ status: 'open' }).catch(() => ({ summary: { open: 0 } })),
        ]);
        setGames(gamesData);
        setCategories(catsData);
        setSiteSettings(settingsRes?.settings || {});
        setOpenIssuesCount(issuesRes?.summary?.open || 0);
      } catch (e) {
        console.error('Failed to load dashboard stats:', e);
      } finally {
        setLoading(false);
      }
    };
    loadStats();
  }, []);

  const totalGames = games.length;
  const publishedCount = games.filter((g) => g.status === 'published').length;
  const testingCount = games.filter((g) => g.status === 'testing').length;
  const totalPlays = games.reduce((sum, g) => sum + Number(g.plays_count || 0), 0);
  const totalLikes = games.reduce((sum, g) => sum + Number(g.likes_count || 0), 0);
  const publishRate = totalGames > 0 ? Math.round((publishedCount / totalGames) * 100) : 0;

  const topGames = [...games]
    .sort((a, b) => Number(b.plays_count || 0) - Number(a.plays_count || 0))
    .slice(0, 5);

  const sortedCategories = [...categories].sort(
    (a, b) => Number(b.games_count || 0) - Number(a.games_count || 0)
  );

  const sourceBreakdown = Object.entries(
    games.reduce((acc, g) => {
      const label = g.source_provider || g.source_type || 'Direct ZIP Upload';
      acc[label] = (acc[label] || 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => b[1] - a[1]);

  const publishedGames = games.filter((g) => g.status === 'published');
  const thinDescCount = publishedGames.filter(
    (g) => String(g.description || '').trim().split(/\s+/).filter(Boolean).length < 25
  ).length;
  const hasDomain = Boolean(siteSettings.site_url) && !/localhost|127\.0\.0\.1|duckdns\.org/i.test(siteSettings.site_url);
  const hasGa4 = /^(G|GT|GTM)-[A-Z0-9]+$/i.test((siteSettings.ga_measurement_id || '').trim());
  const hasClarity = /^[a-z0-9]{6,24}$/i.test((siteSettings.clarity_project_id || '').trim());
  const hasAdsensePub = /^ca-pub-\d{10,}$/i.test((siteSettings.adsense_client_id || '').trim());

  const readinessChecks = [
    {
      label: `15+ Published Games (${publishedCount} live)`,
      ok: publishedCount >= 15,
      action: () => navigate('/games'),
      actionLabel: 'Manage',
    },
    {
      label: thinDescCount === 0 ? 'All live games have helpful descriptions' : `${thinDescCount} live game(s) have short descriptions`,
      ok: publishedCount > 0 && thinDescCount === 0,
      action: () => navigate('/games'),
      actionLabel: 'Edit',
    },
    {
      label: `Zero Open Health Issues (${openIssuesCount} open)`,
      ok: openIssuesCount === 0,
      action: () => navigate('/issues'),
      actionLabel: 'Fix',
    },
    {
      label: 'Trust Pages (/about, /contact, /privacy-policy, /terms, /dmca)',
      ok: true,
    },
    {
      label: hasDomain ? `Custom Domain (${siteSettings.site_url})` : 'Set custom .com domain in Settings',
      ok: hasDomain,
      action: () => navigate('/settings'),
      actionLabel: 'Set',
    },
    {
      label: hasGa4 ? `Google Tag / GA4 Active (${siteSettings.ga_measurement_id})` : 'Add Google Analytics 4 (G-...) or GTM ID',
      ok: hasGa4,
      action: () => navigate('/settings'),
      actionLabel: 'Add',
    },
    {
      label: hasClarity ? `Microsoft Clarity Active (${siteSettings.clarity_project_id})` : 'Add Microsoft Clarity Project ID (Settings)',
      ok: hasClarity,
      action: () => navigate('/settings'),
      actionLabel: 'Add',
    },
    {
      label: hasAdsensePub ? 'AdSense Publisher ID & /ads.txt Ready' : 'Add AdSense Publisher ID (ca-pub-...)',
      ok: hasAdsensePub,
      action: () => navigate('/settings'),
      actionLabel: 'Add',
    },
  ];
  const readinessScore = Math.round(
    (readinessChecks.filter((c) => c.ok).length / readinessChecks.length) * 100
  );

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
        <div>
          <h3 className="fw-bold mb-1">Analytics &amp; Overview</h3>
          <p className="text-muted mb-0">Welcome back, <strong>{user?.email}</strong></p>
        </div>
        <div className="d-flex gap-2">
          <Button variant="outline-dark" href="/" target="_blank" rel="noreferrer">
            <BsBoxArrowUpRight className="me-1" /> Live Portal
          </Button>
          <Button variant="primary" onClick={() => navigate('/games')}>
            <BsPlusLg className="me-1" /> Manage Games
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      <Row className="g-3 mb-4">
        <Col xs={12} sm={6} xl={3}>
          <Card className="dashboard-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="text-muted small fw-semibold text-uppercase">Total Games</span>
                <h3 className="fw-bold my-1">{totalGames}</h3>
                <span className="small text-secondary">{publishedCount} live · {testingCount} testing</span>
              </div>
              <div className="p-3 rounded-circle bg-primary text-white">
                <BsController size={22} />
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={12} sm={6} xl={3}>
          <Card className="dashboard-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="text-muted small fw-semibold text-uppercase">Total Plays</span>
                <h3 className="fw-bold my-1 text-success">{totalPlays.toLocaleString()}</h3>
                <span className="small text-success">{publishRate}% catalog live</span>
              </div>
              <div className="p-3 rounded-circle bg-success text-white">
                <BsPlayCircleFill size={22} />
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={12} sm={6} xl={3}>
          <Card className="dashboard-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="text-muted small fw-semibold text-uppercase">Total Likes</span>
                <h3 className="fw-bold my-1 text-primary">{totalLikes.toLocaleString()}</h3>
                <span className="small text-secondary">Across all games</span>
              </div>
              <div className="p-3 rounded-circle bg-info text-white">
                <BsHandThumbsUpFill size={22} />
              </div>
            </div>
          </Card>
        </Col>

        <Col xs={12} sm={6} xl={3}>
          <Card className="dashboard-card p-3 h-100">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="text-muted small fw-semibold text-uppercase">Categories</span>
                <h3 className="fw-bold my-1">{categories.length}</h3>
                <span className="small text-secondary">{testingCount} awaiting test</span>
              </div>
              <div className="p-3 rounded-circle bg-dark text-white">
                <BsCollectionFill size={22} />
              </div>
            </div>
          </Card>
        </Col>
      </Row>

      {/* Analytics Row */}
      <Row className="g-3 mb-4">
        <Col xs={12}>
          <Card className="border-0 shadow-sm p-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
              <div>
                <h5 className="fw-bold mb-0">Google AdSense &amp; Growth Readiness</h5>
                <small className="text-muted">Live compliance check for first-submission approval on {siteSettings.site_url || 'oggamz.com'}</small>
              </div>
              <Badge bg={readinessScore >= 85 ? 'success' : readinessScore >= 55 ? 'warning' : 'secondary'} text={readinessScore >= 55 && readinessScore < 85 ? 'dark' : undefined} className="px-3 py-2 fs-6">
                {readinessScore}% Ready
              </Badge>
            </div>
            <ProgressBar
              now={readinessScore}
              variant={readinessScore >= 85 ? 'success' : readinessScore >= 55 ? 'warning' : 'primary'}
              className="mb-3"
              style={{ height: '8px' }}
            />
            <Row className="g-2">
              {readinessChecks.map((chk, idx) => (
                <Col key={idx} md={6} xl={4}>
                  <div className={`p-2 px-3 rounded border d-flex justify-content-between align-items-center gap-2 ${chk.ok ? 'bg-success bg-opacity-10 border-success-subtle' : 'bg-light'}`}>
                    <span className="small fw-medium text-truncate" title={chk.label}>
                      {chk.ok ? '✓ ' : '○ '}
                      {chk.label}
                    </span>
                    {!chk.ok && chk.action && (
                      <Button size="sm" variant="outline-primary" className="py-0 px-2 flex-shrink-0" style={{ fontSize: '11px' }} onClick={chk.action}>
                        {chk.actionLabel}
                      </Button>
                    )}
                  </div>
                </Col>
              ))}
            </Row>
          </Card>
        </Col>
      </Row>

      <Row className="g-3">
        <Col lg={7}>
          <Card className="border-0 shadow-sm p-3 h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="fw-bold mb-0">Top Performing Games</h5>
              <Button size="sm" variant="outline-primary" onClick={() => navigate('/games')}>
                View All
              </Button>
            </div>

            {loading ? (
              <div className="text-center py-4"><Spinner animation="border" size="sm" /></div>
            ) : topGames.length === 0 ? (
              <div className="text-center py-5 text-muted">
                <BsHourglassSplit size={32} className="mb-2 opacity-50" />
                <p className="mb-2">No games uploaded yet.</p>
                <Button size="sm" variant="primary" onClick={() => navigate('/games')}>Upload First Game</Button>
              </div>
            ) : (
              <Table hover align="middle" size="sm" className="mb-0">
                <thead className="table-light small text-secondary">
                  <tr>
                    <th>GAME</th>
                    <th>STATUS</th>
                    <th className="text-end">PLAYS</th>
                    <th className="text-end">LIKES</th>
                  </tr>
                </thead>
                <tbody>
                  {topGames.map((g) => (
                    <tr key={g.id}>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          {g.thumbnail ? (
                            <img
                              src={getBackendUrl(g.thumbnail)}
                              alt={g.title}
                              style={{ width: '40px', height: '30px', objectFit: 'cover', borderRadius: '5px' }}
                            />
                          ) : (
                            <div className="p-1 bg-light rounded text-primary">
                              <BsController />
                            </div>
                          )}
                          <div>
                            <div className="fw-semibold small">{g.title}</div>
                            <span className="text-muted" style={{ fontSize: '11px' }}>
                              {g.category_names || 'Uncategorized'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge bg={g.status === 'published' ? 'success' : 'warning'} text={g.status === 'published' ? undefined : 'dark'}>
                          {g.status}
                        </Badge>
                      </td>
                      <td className="text-end fw-semibold">{Number(g.plays_count || 0).toLocaleString()}</td>
                      <td className="text-end fw-semibold text-primary">{Number(g.likes_count || 0).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </Col>

        <Col lg={5}>
          <Card className="border-0 shadow-sm p-3 h-100">
            <h5 className="fw-bold mb-3">Categories Distribution</h5>
            {sortedCategories.length === 0 ? (
              <p className="text-muted small">No categories created yet.</p>
            ) : (
              <div className="d-flex flex-column gap-3 mb-4">
                {sortedCategories.slice(0, 6).map((cat) => {
                  const pct = totalGames > 0 ? Math.round(((cat.games_count || 0) / totalGames) * 100) : 0;
                  return (
                    <div key={cat.id}>
                      <div className="d-flex justify-content-between small mb-1">
                        <span className="fw-semibold">{cat.name}</span>
                        <span className="text-muted">{cat.games_count || 0} games</span>
                      </div>
                      <ProgressBar now={Math.max(pct, 4)} variant="primary" style={{ height: '6px' }} />
                    </div>
                  );
                })}
              </div>
            )}

            <hr className="my-3" />
            <h6 className="fw-bold mb-2">Games by Source <span className="text-muted fw-normal small">(Admin Only)</span></h6>
            {sourceBreakdown.length === 0 ? (
              <p className="text-muted small mb-3">No games added yet.</p>
            ) : (
              <div className="d-flex flex-wrap gap-2 mb-3">
                {sourceBreakdown.map(([srcName, srcCount]) => (
                  <Badge key={srcName} bg="light" text="dark" className="border px-2 py-1 fw-normal">
                    <span className="fw-semibold">{srcName}</span>: {srcCount}
                  </Badge>
                ))}
              </div>
            )}

            <hr className="my-3" />
            <h6 className="fw-bold mb-2">Quick Modules</h6>
            <div className="d-grid gap-2">
              <Button variant="outline-danger" size="sm" className="text-start d-flex align-items-center justify-content-between" onClick={() => navigate('/issues')}>
                <span className="d-flex align-items-center gap-2"><BsBugFill /> Issues &amp; Game Health Tracker</span>
                <Badge bg={games.some((g) => g.health_status === 'needs_fix') ? 'danger' : 'success'}>
                  {games.filter((g) => g.health_status === 'needs_fix').length} open
                </Badge>
              </Button>
              <Button variant="outline-secondary" size="sm" className="text-start d-flex align-items-center gap-2" onClick={() => navigate('/sources')}>
                <BsCloudDownloadFill /> Game Sources &amp; Auto-Healer Guide
              </Button>
              <Button variant="outline-secondary" size="sm" className="text-start d-flex align-items-center gap-2" onClick={() => navigate('/settings')}>
                <BsGearFill /> Configure SEO, Analytics &amp; AdSense (&lt;1ms API)
              </Button>
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default DashboardPage;
