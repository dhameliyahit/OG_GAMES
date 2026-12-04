import React, { useState, useEffect } from 'react';
import {
  Card,
  Row,
  Col,
  Badge,
  Button,
  ButtonGroup,
  Spinner,
  Alert,
  Form,
} from 'react-bootstrap';
import {
  BsExclamationTriangleFill,
  BsShieldCheck,
  BsCheckCircleFill,
  BsWrenchAdjustableCircleFill,
  BsTrash,
  BsCheck2,
  BsArrowRepeat,
} from 'react-icons/bs';
import { getIssues, updateIssue, deleteIssue, healGame, getGames, scanAllGamesHealth } from '../services/api';

const IssuesPage = () => {
  const [issues, setIssues] = useState([]);
  const [games, setGames] = useState([]);
  const [summary, setSummary] = useState({ open: 0, auto_fixed: 0, resolved: 0 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [gameFilter, setGameFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [scanningAll, setScanningAll] = useState(false);
  const [busyIds, setBusyIds] = useState({});
  const [notice, setNotice] = useState(null);

  const loadData = async ({ silent = false } = {}) => {
    try {
      if (!silent && issues.length === 0) setLoading(true);
      const [issueData, gamesData] = await Promise.all([
        getIssues({ gameId: gameFilter, status: statusFilter }),
        getGames('all'),
      ]);
      setIssues(issueData.issues || []);
      setSummary(issueData.summary || { open: 0, auto_fixed: 0, resolved: 0 });
      setGames(gamesData || []);
    } catch (err) {
      setNotice({ variant: 'danger', text: 'Failed to load issues: ' + err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, gameFilter]);

  const setBusy = (key, flag) => {
    setBusyIds((prev) => {
      const next = { ...prev };
      if (flag) next[key] = true;
      else delete next[key];
      return next;
    });
  };

  const handleResolve = async (issue, nextStatus) => {
    try {
      setBusy(issue.id, true);
      await updateIssue(issue.id, { status: nextStatus });
      setNotice({ variant: 'success', text: `Issue marked as "${nextStatus}".` });
      await loadData({ silent: true });
    } catch (err) {
      setNotice({ variant: 'danger', text: err.message });
    } finally {
      setBusy(issue.id, false);
    }
  };

  const handleHealGame = async (gameId, title) => {
    const key = `heal-${gameId}`;
    try {
      setBusy(key, true);
      const res = await healGame(gameId);
      setNotice({
        variant: 'info',
        text: `${title}: ${res.message}`,
      });
      await loadData({ silent: true });
    } catch (err) {
      setNotice({ variant: 'danger', text: err.response?.data?.message || err.message });
    } finally {
      setBusy(key, false);
    }
  };

  const handleScanAll = async () => {
    try {
      setScanningAll(true);
      const res = await scanAllGamesHealth();
      setNotice({
        variant: res.needs_fix > 0 ? 'warning' : 'success',
        text: res.message,
      });
      await loadData({ silent: true });
    } catch (err) {
      setNotice({ variant: 'danger', text: err.response?.data?.message || err.message });
    } finally {
      setScanningAll(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      setBusy(id, true);
      await deleteIssue(id);
      setIssues((prev) => prev.filter((i) => i.id !== id));
      await loadData({ silent: true });
    } catch (err) {
      setNotice({ variant: 'danger', text: err.message });
    } finally {
      setBusy(id, false);
    }
  };

  const renderStatusBadge = (issue) => {
    if (issue.status === 'auto_fixed') return <Badge bg="info" text="dark">Auto-Fixed</Badge>;
    if (issue.status === 'resolved') return <Badge bg="success">Resolved</Badge>;
    return <Badge bg="danger">Needs Fix</Badge>;
  };

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
        <div>
          <h3 className="fw-bold mb-1">Game Health &amp; Error Tracker</h3>
          <p className="text-muted mb-0">
            Early static audit diagnostics, runtime iframe errors, and applied Auto-Healer fixes stored in SQLite.
          </p>
        </div>
        <div className="d-flex gap-2">
          <Button variant="primary" onClick={handleScanAll} disabled={scanningAll}>
            <BsShieldCheck className="me-1" />
            {scanningAll ? 'Sweeping All Games...' : 'Run Full Health Sweep'}
          </Button>
          <Button variant="outline-primary" onClick={() => loadData()} disabled={loading}>
            <BsArrowRepeat className="me-1" /> Refresh
          </Button>
        </div>
      </div>

      {notice && (
        <Alert variant={notice.variant} dismissible onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}

      {/* Summary KPIs */}
      <Row className="g-3 mb-4">
        <Col md={4}>
          <Card className="border-0 shadow-sm p-3">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="small text-muted fw-semibold text-uppercase">Needs Fix</span>
                <h3 className="fw-bold text-danger mb-0">{summary.open}</h3>
              </div>
              <div className="p-3 rounded-circle bg-danger bg-opacity-10 text-danger">
                <BsExclamationTriangleFill size={22} />
              </div>
            </div>
          </Card>
        </Col>
        <Col md={4}>
          <Card className="border-0 shadow-sm p-3">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="small text-muted fw-semibold text-uppercase">Auto-Fixed by Healer</span>
                <h3 className="fw-bold text-info mb-0">{summary.auto_fixed}</h3>
              </div>
              <div className="p-3 rounded-circle bg-info bg-opacity-10 text-info">
                <BsShieldCheck size={22} />
              </div>
            </div>
          </Card>
        </Col>
        <Col md={4}>
          <Card className="border-0 shadow-sm p-3">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <span className="small text-muted fw-semibold text-uppercase">Resolved</span>
                <h3 className="fw-bold text-success mb-0">{summary.resolved}</h3>
              </div>
              <div className="p-3 rounded-circle bg-success bg-opacity-10 text-success">
                <BsCheckCircleFill size={22} />
              </div>
            </div>
          </Card>
        </Col>
      </Row>

      {/* Filter Bar */}
      <Card className="border-0 shadow-sm p-3 mb-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <ButtonGroup size="sm">
            {[
              { id: 'all', label: 'All Issues' },
              { id: 'open', label: 'Needs Fix' },
              { id: 'auto_fixed', label: 'Auto-Fixed' },
              { id: 'resolved', label: 'Resolved' },
            ].map((tab) => (
              <Button
                key={tab.id}
                variant={statusFilter === tab.id ? 'primary' : 'outline-secondary'}
                onClick={() => setStatusFilter(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </ButtonGroup>

          <Form.Select
            size="sm"
            style={{ width: '240px' }}
            value={gameFilter}
            onChange={(e) => setGameFilter(e.target.value)}
          >
            <option value="">All Games</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>{g.title}</option>
            ))}
          </Form.Select>
        </div>
      </Card>

      {/* Issue List */}
      {loading ? (
        <div className="bg-white rounded-3 shadow-sm text-center py-5">
          <Spinner animation="border" variant="primary" />
        </div>
      ) : issues.length === 0 ? (
        <Card className="border-0 shadow-sm text-center py-5 text-muted">
          <BsShieldCheck size={44} className="mx-auto mb-2 text-success opacity-75" />
          <h6 className="fw-bold text-dark">All Clear — No Tracked Issues Here!</h6>
          <p className="small mb-0">
            Errors caught during ZIP upload audits or live iframe gameplay appear here automatically with fix suggestions.
          </p>
        </Card>
      ) : (
        <div className="d-flex flex-column gap-3">
          {issues.map((issue) => (
            <Card key={issue.id} className="border-0 shadow-sm p-3">
              <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
                <div className="d-flex flex-wrap align-items-center gap-2">
                  {renderStatusBadge(issue)}
                  <Badge bg="dark">{issue.game_title}</Badge>
                  <Badge bg="light" text="dark" className="border">{issue.issue_type}</Badge>
                  <Badge bg="light" text="secondary" className="border">{issue.source}</Badge>
                  {issue.occurrences > 1 && (
                    <Badge bg="warning" text="dark">{issue.occurrences}x seen</Badge>
                  )}
                </div>

                <small className="text-muted">
                  Last seen: {issue.last_seen_at}
                </small>
              </div>

              <div className="fw-semibold text-dark mb-1">{issue.message}</div>
              {issue.asset_url && (
                <div className="small text-muted mb-2">
                  Asset / File: <code className="text-break">{issue.asset_url}</code>
                </div>
              )}

              <div className="p-2 px-3 rounded bg-light border small text-secondary mb-3">
                <strong className="text-dark">Solution / Action:</strong> {issue.solution}
              </div>

              <div className="d-flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline-primary"
                  disabled={Boolean(busyIds[`heal-${issue.game_id}`])}
                  onClick={() => handleHealGame(issue.game_id, issue.game_title)}
                >
                  <BsWrenchAdjustableCircleFill className="me-1" />
                  {busyIds[`heal-${issue.game_id}`] ? 'Scanning...' : 'Scan & Auto-Heal'}
                </Button>

                {issue.status === 'open' ? (
                  <Button
                    size="sm"
                    variant="outline-success"
                    disabled={Boolean(busyIds[issue.id])}
                    onClick={() => handleResolve(issue, 'resolved')}
                  >
                    <BsCheck2 className="me-1" /> Mark Resolved
                  </Button>
                ) : issue.status === 'resolved' ? (
                  <Button
                    size="sm"
                    variant="outline-warning"
                    disabled={Boolean(busyIds[issue.id])}
                    onClick={() => handleResolve(issue, 'open')}
                  >
                    Reopen
                  </Button>
                ) : null}

                <Button
                  size="sm"
                  variant="outline-danger"
                  className="ms-auto"
                  disabled={Boolean(busyIds[issue.id])}
                  onClick={() => handleDelete(issue.id)}
                  title="Remove log"
                >
                  {busyIds[issue.id] ? <Spinner size="sm" animation="border" /> : <BsTrash />}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default IssuesPage;
