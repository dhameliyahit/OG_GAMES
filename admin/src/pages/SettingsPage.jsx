import React, { useState, useEffect } from 'react';
import { Card, Form, Button, Row, Col, Alert, Badge, Spinner, Table } from 'react-bootstrap';
import {
  BsLightningChargeFill,
  BsSave,
  BsGlobe,
  BsGraphUpArrow,
  BsEnvelopeFill,
  BsTrash,
  BsCheck2Circle,
  BsShieldCheck,
  BsLockFill,
} from 'react-icons/bs';
import {
  getSiteSettings,
  updateSiteSettings,
  getContactMessages,
  updateContactStatus,
  deleteContactMessage,
  changeAdminPassword,
  ADMIN_TOKEN_KEY,
} from '../services/api';

const SettingsPage = () => {
  const [settings, setSettings] = useState({
    site_name: 'OG Gamz',
    tagline: 'Play Free Online Browser Games',
    site_url: 'https://oggamz.com',
    contact_email: 'support@oggamz.com',
    meta_title: 'OG Gamz - Free Online Browser Games',
    meta_description: '',
    ga_measurement_id: '',
    clarity_project_id: '',
    adsense_client_id: '',
    adsense_slot_id: '',
    adsense_enabled: 'false',
    adsense_verification_meta: 'true',
    custom_ads_txt: '',
    show_category_bar: 'true',
    show_play_next: 'true',
    auto_healer_enabled: 'true',
  });
  const [inbox, setInbox] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [latencyMs, setLatencyMs] = useState(null);
  const [message, setMessage] = useState(null);
  const [credForm, setCredForm] = useState({ currentPassword: '', newEmail: '', newPassword: '' });
  const [credSaving, setCredSaving] = useState(false);

  const loadAll = async () => {
    try {
      setLoading(true);
      const [res, contactRes] = await Promise.all([
        getSiteSettings(),
        getContactMessages().catch(() => ({ messages: [] })),
      ]);
      if (res.settings) setSettings((prev) => ({ ...prev, ...res.settings }));
      if (res.latency_ms !== undefined) setLatencyMs(res.latency_ms);
      setInbox(contactRes?.messages || []);
    } catch (err) {
      setMessage({ type: 'danger', text: 'Failed to load settings: ' + err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleChange = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const applyOgGamzDefaults = () => {
    setSettings((prev) => ({
      ...prev,
      site_name: 'OG Gamz',
      tagline: 'Play Free Online Browser Games',
      site_url: 'https://oggamz.com',
      contact_email: 'support@oggamz.com',
      meta_title: 'OG Gamz - Free Online Browser Games',
      meta_description:
        'Play curated instant HTML5 & WebGL browser games for free on desktop and mobile at OG Gamz (oggamz.com). No downloads or installs required.',
    }));
    setMessage({
      type: 'info',
      text: 'OG Gamz (oggamz.com) brand defaults filled in. Click "Save Configuration" to apply live.',
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setMessage(null);
      const res = await updateSiteSettings(settings);
      if (res.latency_ms !== undefined) setLatencyMs(res.latency_ms);
      setMessage({
        type: 'success',
        text: `Settings saved and synced to RAM cache in ${res.latency_ms ?? '<1'} ms! Live on client portal & /ads.txt.`,
      });
    } catch (err) {
      setMessage({ type: 'danger', text: err.response?.data?.message || err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleMarkMessage = async (id, status) => {
    await updateContactStatus(id, status);
    setInbox((prev) => prev.map((m) => (m.id === id ? { ...m, status } : m)));
  };

  const handleDeleteMessage = async (id) => {
    await deleteContactMessage(id);
    setInbox((prev) => prev.filter((m) => m.id !== id));
  };

  const handleUpdateCredentials = async (e) => {
    e.preventDefault();
    try {
      setCredSaving(true);
      setMessage(null);
      const res = await changeAdminPassword(credForm);
      if (res.token && res.user) {
        localStorage.setItem(ADMIN_TOKEN_KEY, res.token);
        localStorage.setItem('oggames_admin_user', JSON.stringify(res.user));
      }
      setCredForm({ currentPassword: '', newEmail: '', newPassword: '' });
      setMessage({ type: 'success', text: res.message || 'Admin credentials updated!' });
    } catch (err) {
      setMessage({ type: 'danger', text: err.response?.data?.message || err.message });
    } finally {
      setCredSaving(false);
    }
  };

  const cleanPubId = (settings.adsense_client_id || '').trim().replace(/^ca-/i, '');
  const autoAdsTxt =
    (settings.custom_ads_txt || '').trim() ||
    (/^pub-\d{10,}$/i.test(cleanPubId)
      ? `google.com, ${cleanPubId}, DIRECT, f08c47fec0942fa0`
      : '# Enter your AdSense Publisher ID (ca-pub-...) above to auto-publish /ads.txt');

  if (loading) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" variant="primary" />
        <p className="text-muted mt-2">Loading configuration...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
        <div>
          <h3 className="fw-bold mb-1">Platform Settings, Analytics &amp; AdSense</h3>
          <p className="text-muted mb-0">
            Configure domain SEO, Google Analytics 4, AdSense &amp; /ads.txt, and Contact Inbox.
          </p>
        </div>
        <div className="d-flex align-items-center gap-2">
          <Button variant="outline-primary" size="sm" onClick={applyOgGamzDefaults}>
            Apply OG Gamz (oggamz.com) Preset
          </Button>
          {latencyMs !== null && (
            <Badge bg="success" className="px-3 py-2 d-inline-flex align-items-center gap-1">
              <BsLightningChargeFill /> Cache: {latencyMs} ms
            </Badge>
          )}
        </div>
      </div>

      {message && (
        <Alert variant={message.type} dismissible onClose={() => setMessage(null)}>
          {message.text}
        </Alert>
      )}

      <Form onSubmit={handleSave}>
        <Row className="g-3">
          {/* SEO & Branding */}
          <Col lg={6}>
            <Card className="border-0 shadow-sm p-4 h-100">
              <h5 className="fw-bold mb-3 d-flex align-items-center gap-2">
                <BsGlobe className="text-primary" /> Site Identity, Contact &amp; SEO
              </h5>

              <Row className="g-2 mb-3">
                <Col sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small">Site Name</Form.Label>
                    <Form.Control
                      value={settings.site_name}
                      onChange={(e) => handleChange('site_name', e.target.value)}
                    />
                  </Form.Group>
                </Col>
                <Col sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small">Support / DMCA Email</Form.Label>
                    <Form.Control
                      type="email"
                      placeholder="support@oggamz.com"
                      value={settings.contact_email || ''}
                      onChange={(e) => handleChange('contact_email', e.target.value)}
                    />
                  </Form.Group>
                </Col>
              </Row>

              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small">Canonical Domain URL (SEO, Sitemap, Policy Pages)</Form.Label>
                <Form.Control
                  type="url"
                  placeholder="https://oggamz.com"
                  value={settings.site_url}
                  onChange={(e) => handleChange('site_url', e.target.value)}
                />
              </Form.Group>

              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small">Homepage Meta Title</Form.Label>
                <Form.Control
                  value={settings.meta_title}
                  onChange={(e) => handleChange('meta_title', e.target.value)}
                />
              </Form.Group>

              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small">Homepage Meta Description</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={3}
                  value={settings.meta_description}
                  onChange={(e) => handleChange('meta_description', e.target.value)}
                />
              </Form.Group>

              <div className="p-3 rounded bg-light border">
                <div className="fw-semibold small mb-2">Portal Display Features</div>
                <Form.Check
                  type="switch"
                  id="catbar-toggle"
                  label="Show 3D Category Bar with Game Counts"
                  className="mb-2 small"
                  checked={settings.show_category_bar !== 'false'}
                  onChange={(e) => handleChange('show_category_bar', e.target.checked ? 'true' : 'false')}
                />
                <Form.Check
                  type="switch"
                  id="playnext-toggle"
                  label='Show "Play Next" Sidebar on Game Page'
                  className="mb-2 small"
                  checked={settings.show_play_next !== 'false'}
                  onChange={(e) => handleChange('show_play_next', e.target.checked ? 'true' : 'false')}
                />
                <Form.Check
                  type="switch"
                  id="healer-toggle"
                  label="Enable Auto-Healer V3 (Mic Off + Silent Fallback)"
                  className="small"
                  checked={settings.auto_healer_enabled !== 'false'}
                  onChange={(e) => handleChange('auto_healer_enabled', e.target.checked ? 'true' : 'false')}
                />
              </div>
            </Card>
          </Col>

          {/* Analytics & AdSense */}
          <Col lg={6}>
            <Card className="border-0 shadow-sm p-4 h-100">
              <h5 className="fw-bold mb-3 d-flex align-items-center gap-2">
                <BsGraphUpArrow className="text-success" /> Analytics (GA4 + Clarity) &amp; Google AdSense
              </h5>

              <Row className="g-2 mb-3">
                <Col sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small">Google Analytics 4 / GTM ID</Form.Label>
                    <Form.Control
                      placeholder="G-XXXXXXXXXX or GTM-XXXXXXX"
                      value={settings.ga_measurement_id}
                      onChange={(e) => handleChange('ga_measurement_id', e.target.value)}
                    />
                    <Form.Text className="text-muted">Supports G-... (GA4) or GTM-... ID</Form.Text>
                  </Form.Group>
                </Col>
                <Col sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small">Microsoft Clarity Project ID</Form.Label>
                    <Form.Control
                      placeholder="e.g. q9x8abc123"
                      value={settings.clarity_project_id || ''}
                      onChange={(e) => handleChange('clarity_project_id', e.target.value)}
                    />
                    <Form.Text className="text-muted">Free heatmaps &amp; live session replays</Form.Text>
                  </Form.Group>
                </Col>
              </Row>

              <hr className="my-3" />

              <div className="d-flex flex-wrap gap-3 mb-3">
                <Form.Check
                  type="switch"
                  id="adsense-toggle"
                  label="Show Ad Banners (Keep OFF until AdSense approves)"
                  className="fw-semibold"
                  checked={settings.adsense_enabled === 'true'}
                  onChange={(e) => handleChange('adsense_enabled', e.target.checked ? 'true' : 'false')}
                />
                <Form.Check
                  type="switch"
                  id="adsense-meta-toggle"
                  label="Inject Ownership Verification Meta Tag"
                  className="small"
                  checked={settings.adsense_verification_meta !== 'false'}
                  onChange={(e) => handleChange('adsense_verification_meta', e.target.checked ? 'true' : 'false')}
                />
              </div>

              <Row className="g-2 mb-3">
                <Col sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small">AdSense Publisher ID</Form.Label>
                    <Form.Control
                      placeholder="ca-pub-xxxxxxxxxxxxxxxx"
                      value={settings.adsense_client_id}
                      onChange={(e) => handleChange('adsense_client_id', e.target.value)}
                    />
                  </Form.Group>
                </Col>
                <Col sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small">Numeric Ad Slot ID (Optional)</Form.Label>
                    <Form.Control
                      placeholder="1234567890 (leave empty for Auto Ads)"
                      value={settings.adsense_slot_id}
                      onChange={(e) => handleChange('adsense_slot_id', e.target.value)}
                    />
                  </Form.Group>
                </Col>
              </Row>

              <Form.Group className="mb-2">
                <Form.Label className="fw-semibold small d-flex justify-content-between">
                  <span>Custom /ads.txt Override (Optional)</span>
                  <a href="/ads.txt" target="_blank" rel="noreferrer" className="small text-decoration-none">
                    Preview /ads.txt ↗
                  </a>
                </Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  placeholder="Leave blank to auto-generate from Publisher ID above"
                  value={settings.custom_ads_txt || ''}
                  onChange={(e) => handleChange('custom_ads_txt', e.target.value)}
                />
              </Form.Group>

              <div className="p-2 px-3 rounded bg-dark text-light font-monospace small mb-3">
                <div className="text-secondary mb-1" style={{ fontSize: '11px' }}>Live /ads.txt output:</div>
                <div className="text-break">{autoAdsTxt}</div>
              </div>

              <div className="p-2 px-3 rounded bg-success bg-opacity-10 border border-success-subtle small text-success d-flex align-items-center gap-2">
                <BsShieldCheck className="flex-shrink-0" size={16} />
                <span>
                  Single global AdSense script enforced (zero duplicate pushes or broken slots) + Privacy, Terms,
                  About, Contact &amp; DMCA pages linked in footer.
                </span>
              </div>
            </Card>
          </Col>
        </Row>

        <div className="mt-4 d-flex justify-content-end">
          <Button type="submit" variant="primary" size="lg" disabled={saving} className="px-4 fw-semibold">
            <BsSave className="me-2" />
            {saving ? 'Saving...' : 'Save Configuration'}
          </Button>
        </div>
      </Form>

      {/* Security: Change Admin Login Email & Password */}
      <Card className="border-0 shadow-sm p-4 mt-4">
        <h5 className="fw-bold mb-1 d-flex align-items-center gap-2">
          <BsLockFill className="text-danger" /> Admin Security &amp; Login Credentials
        </h5>
        <p className="text-muted small mb-3">
          Change your Admin login email and password before deploying live on your custom domain.
        </p>
        <Form onSubmit={handleUpdateCredentials}>
          <Row className="g-2 align-items-end">
            <Col md={3}>
              <Form.Group>
                <Form.Label className="small fw-semibold">Current Password</Form.Label>
                <Form.Control
                  type="password"
                  value={credForm.currentPassword}
                  onChange={(e) => setCredForm((p) => ({ ...p, currentPassword: e.target.value }))}
                  required
                />
              </Form.Group>
            </Col>
            <Col md={3}>
              <Form.Group>
                <Form.Label className="small fw-semibold">New Admin Email (Optional)</Form.Label>
                <Form.Control
                  type="email"
                  placeholder="admin@oggamz.com"
                  value={credForm.newEmail}
                  onChange={(e) => setCredForm((p) => ({ ...p, newEmail: e.target.value }))}
                />
              </Form.Group>
            </Col>
            <Col md={4}>
              <Form.Group>
                <Form.Label className="small fw-semibold">New Password (Min 6 chars)</Form.Label>
                <Form.Control
                  type="password"
                  minLength={6}
                  value={credForm.newPassword}
                  onChange={(e) => setCredForm((p) => ({ ...p, newPassword: e.target.value }))}
                />
              </Form.Group>
            </Col>
            <Col md={2}>
              <Button type="submit" variant="dark" className="w-100" disabled={credSaving}>
                {credSaving ? 'Updating...' : 'Update Login'}
              </Button>
            </Col>
          </Row>
        </Form>
      </Card>

      {/* Contact / DMCA Messages Inbox */}
      <Card className="border-0 shadow-sm p-4 mt-4">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h5 className="fw-bold mb-0 d-flex align-items-center gap-2">
            <BsEnvelopeFill className="text-primary" /> Contact &amp; DMCA Inbox
          </h5>
          <Badge bg="secondary">{inbox.length} total</Badge>
        </div>

        {inbox.length === 0 ? (
          <p className="text-muted small mb-0">
            No messages yet. Submissions from <code>/contact</code> appear here automatically.
          </p>
        ) : (
          <div className="table-responsive">
            <Table hover size="sm" align="middle" className="mb-0">
              <thead className="table-light small">
                <tr>
                  <th>From</th>
                  <th>Subject</th>
                  <th>Message</th>
                  <th>Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {inbox.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="fw-semibold small">{item.name}</div>
                      <small className="text-muted">{item.email}</small>
                    </td>
                    <td><Badge bg="light" text="dark" className="border">{item.subject}</Badge></td>
                    <td className="small text-break" style={{ maxWidth: '340px' }}>{item.message}</td>
                    <td>
                      <Badge bg={item.status === 'unread' ? 'warning' : 'success'} text={item.status === 'unread' ? 'dark' : undefined}>
                        {item.status}
                      </Badge>
                    </td>
                    <td className="text-end text-nowrap">
                      {item.status !== 'resolved' && (
                        <Button
                          size="sm"
                          variant="outline-success"
                          className="me-1"
                          onClick={() => handleMarkMessage(item.id, 'resolved')}
                          title="Mark Resolved"
                        >
                          <BsCheck2Circle />
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline-danger"
                        onClick={() => handleDeleteMessage(item.id)}
                        title="Delete"
                      >
                        <BsTrash />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
};

export default SettingsPage;
