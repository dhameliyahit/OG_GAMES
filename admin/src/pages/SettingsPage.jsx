import React, { useState, useEffect } from 'react';
import { Card, Form, Button, Row, Col, Alert, Badge, Spinner } from 'react-bootstrap';
import { BsLightningChargeFill, BsSave, BsGlobe, BsGraphUpArrow } from 'react-icons/bs';
import { getSiteSettings, updateSiteSettings } from '../services/api';

const SettingsPage = () => {
  const [settings, setSettings] = useState({
    site_name: 'OG Games',
    tagline: 'Play Free Online Web Games',
    site_url: 'https://oggames.duckdns.org',
    meta_title: 'OG Games - Free Online Browser Games',
    meta_description: '',
    ga_measurement_id: '',
    adsense_client_id: '',
    adsense_slot_id: '',
    adsense_enabled: 'false',
    show_category_bar: 'true',
    show_play_next: 'true',
    auto_healer_enabled: 'true',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [latencyMs, setLatencyMs] = useState(null);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const res = await getSiteSettings();
        if (res.settings) setSettings((prev) => ({ ...prev, ...res.settings }));
        if (res.latency_ms !== undefined) setLatencyMs(res.latency_ms);
      } catch (err) {
        setMessage({ type: 'danger', text: 'Failed to load settings: ' + err.message });
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleChange = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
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
        text: `Settings saved and synced to RAM cache in ${res.latency_ms ?? '<1'} ms! Changes are immediately live on the client portal.`,
      });
    } catch (err) {
      setMessage({ type: 'danger', text: err.response?.data?.message || err.message });
    } finally {
      setSaving(false);
    }
  };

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
          <h3 className="fw-bold mb-1">Platform Settings &amp; Analytics</h3>
          <p className="text-muted mb-0">
            Configure SEO, Google Analytics, AdSense monetization, and portal layout instantly.
          </p>
        </div>
        {latencyMs !== null && (
          <Badge bg="success" className="px-3 py-2 d-inline-flex align-items-center gap-1">
            <BsLightningChargeFill /> API Cache Speed: {latencyMs} ms
          </Badge>
        )}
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
                <BsGlobe className="text-primary" /> Site Identity &amp; SEO
              </h5>

              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small">Site Name</Form.Label>
                <Form.Control
                  value={settings.site_name}
                  onChange={(e) => handleChange('site_name', e.target.value)}
                />
              </Form.Group>

              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small">Canonical Domain URL (for SEO &amp; Sitemap)</Form.Label>
                <Form.Control
                  type="url"
                  placeholder="https://oggames.duckdns.org"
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

              <Form.Group className="mb-0">
                <Form.Label className="fw-semibold small">Homepage Meta Description</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={3}
                  value={settings.meta_description}
                  onChange={(e) => handleChange('meta_description', e.target.value)}
                />
              </Form.Group>
            </Card>
          </Col>

          {/* Analytics & AdSense + Display Toggles */}
          <Col lg={6}>
            <Card className="border-0 shadow-sm p-4 mb-3">
              <h5 className="fw-bold mb-3 d-flex align-items-center gap-2">
                <BsGraphUpArrow className="text-success" /> Analytics &amp; AdSense
              </h5>

              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small">Google Analytics 4 Measurement ID</Form.Label>
                <Form.Control
                  placeholder="G-XXXXXXXXXX"
                  value={settings.ga_measurement_id}
                  onChange={(e) => handleChange('ga_measurement_id', e.target.value)}
                />
              </Form.Group>

              <Form.Check
                type="switch"
                id="adsense-toggle"
                label="Enable Google AdSense Placements"
                className="fw-semibold mb-3"
                checked={settings.adsense_enabled === 'true'}
                onChange={(e) => handleChange('adsense_enabled', e.target.checked ? 'true' : 'false')}
              />

              <Row className="g-2">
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
                    <Form.Label className="fw-semibold small">Default Ad Slot ID</Form.Label>
                    <Form.Control
                      placeholder="1234567890"
                      value={settings.adsense_slot_id}
                      onChange={(e) => handleChange('adsense_slot_id', e.target.value)}
                    />
                  </Form.Group>
                </Col>
              </Row>
            </Card>

            <Card className="border-0 shadow-sm p-4">
              <h5 className="fw-bold mb-3">Portal Features</h5>

              <Form.Check
                type="switch"
                id="catbar-toggle"
                label="Show 3D Category Bar on Homepage"
                className="mb-2"
                checked={settings.show_category_bar !== 'false'}
                onChange={(e) => handleChange('show_category_bar', e.target.checked ? 'true' : 'false')}
              />

              <Form.Check
                type="switch"
                id="playnext-toggle"
                label='Show "Play Next" Sidebar on Game Page'
                className="mb-2"
                checked={settings.show_play_next !== 'false'}
                onChange={(e) => handleChange('show_play_next', e.target.checked ? 'true' : 'false')}
              />

              <Form.Check
                type="switch"
                id="healer-toggle"
                label="Enable Auto-Healer on ZIP Uploads"
                checked={settings.auto_healer_enabled !== 'false'}
                onChange={(e) => handleChange('auto_healer_enabled', e.target.checked ? 'true' : 'false')}
              />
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
    </div>
  );
};

export default SettingsPage;
