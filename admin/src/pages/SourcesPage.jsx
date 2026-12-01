import React, { useState } from 'react';
import {
  Card,
  Row,
  Col,
  Badge,
  Button,
  Alert,
  Tabs,
  Tab,
  Form,
  Spinner,
} from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import {
  BsCloudDownloadFill,
  BsShieldCheck,
  BsFileEarmarkZipFill,
  BsLink45Deg,
  BsClipboard,
  BsCheck2,
  BsPlusLg,
  BsCheckCircleFill,
  BsHddStackFill,
  BsStars,
} from 'react-icons/bs';
import { previewAutoFetch, importAutoFetchGame } from '../services/api';

const HTTRACK_SCAN_RULE = '+*.png +*.jpg +*.jpeg +*.webp +*.svg +*.css +*.js +*.json +*.mp3 +*.ogg +*.wav +*.wasm +*.data';

const SourcesPage = () => {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  // Auto-Fetch Feed State
  const [provider, setProvider] = useState('gamemonetize');
  const [category, setCategory] = useState('all');
  const [count, setCount] = useState(20);
  const [customFeedUrl, setCustomFeedUrl] = useState('');
  const [feedItems, setFeedItems] = useState([]);
  const [fetchingFeed, setFetchingFeed] = useState(false);
  const [importingSlug, setImportingSlug] = useState(null);
  const [feedMessage, setFeedMessage] = useState(null);

  // Remote ZIP URL Import State
  const [zipForm, setZipForm] = useState({
    title: '',
    zipUrl: '',
    thumb: '',
    category: 'Arcade',
    developer: '',
    description: '',
  });
  const [zipImporting, setZipImporting] = useState(false);

  const copyRule = () => {
    navigator.clipboard.writeText(HTTRACK_SCAN_RULE);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleFetchFeed = async (e) => {
    e.preventDefault();
    try {
      setFetchingFeed(true);
      setFeedMessage(null);
      const res = await previewAutoFetch({
        provider,
        category,
        count,
        feedUrl: customFeedUrl,
      });
      setFeedItems(res.items || []);
      if ((res.items || []).length === 0) {
        setFeedMessage({ variant: 'warning', text: 'No games returned from feed for this filter.' });
      }
    } catch (err) {
      setFeedMessage({
        variant: 'danger',
        text: err.response?.data?.message || err.message || 'Could not fetch remote catalog.',
      });
    } finally {
      setFetchingFeed(false);
    }
  };

  const handleImportFeedItem = async (item) => {
    try {
      setImportingSlug(item.slug);
      setFeedMessage(null);
      const res = await importAutoFetchGame({
        mode: 'embed',
        ...item,
      });
      setFeedItems((prev) =>
        prev.map((x) => (x.slug === item.slug ? { ...x, already_imported: true, imported_status: res.verification?.verification_status } : x))
      );
      setFeedMessage({
        variant: res.verification?.verification_status === 'failed' ? 'warning' : 'success',
        text: res.message,
      });
    } catch (err) {
      setFeedMessage({
        variant: 'danger',
        text: err.response?.data?.message || err.message,
      });
    } finally {
      setImportingSlug(null);
    }
  };

  const handleImportRemoteZip = async (e) => {
    e.preventDefault();
    try {
      setZipImporting(true);
      setFeedMessage(null);
      const res = await importAutoFetchGame({
        mode: 'zip_url',
        ...zipForm,
      });
      setFeedMessage({
        variant: res.verification?.verification_status === 'failed' ? 'warning' : 'success',
        text: `${res.message} (Cleaned disk size: ${res.verification?.size_kb || 0} KB)`,
      });
      setZipForm({ title: '', zipUrl: '', thumb: '', category: 'Arcade', developer: '', description: '' });
    } catch (err) {
      setFeedMessage({
        variant: 'danger',
        text: err.response?.data?.message || err.message,
      });
    } finally {
      setZipImporting(false);
    }
  };

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
        <div>
          <h3 className="fw-bold mb-1">Auto-Fetch &amp; Game Sources</h3>
          <p className="text-muted mb-0">
            Auto-fetch zero-storage CDN games or remote ZIP packages with instant automated verification before manual testing.
          </p>
        </div>
        <Button variant="primary" onClick={() => navigate('/games')}>
          <BsCheckCircleFill className="me-1" /> Open Games Queue
        </Button>
      </div>

      {feedMessage && (
        <Alert variant={feedMessage.variant} dismissible onClose={() => setFeedMessage(null)}>
          {feedMessage.text}
        </Alert>
      )}

      <Tabs defaultActiveKey="autofetch" className="mb-3 fw-semibold">
        {/* TAB 1: AUTO-FETCH FEED */}
        <Tab eventKey="autofetch" title="⚡ Auto-Fetch Feed (0 MB Storage)">
          <Card className="border-0 shadow-sm p-3 mb-3">
            <Form onSubmit={handleFetchFeed}>
              <Row className="g-2 align-items-end">
                <Col md={3}>
                  <Form.Label className="small fw-semibold">Feed Source</Form.Label>
                  <Form.Select value={provider} onChange={(e) => setProvider(e.target.value)}>
                    <option value="gamemonetize">GameMonetize Public Feed (CDN)</option>
                    <option value="custom_json">Custom JSON Feed URL</option>
                  </Form.Select>
                </Col>

                {provider === 'gamemonetize' ? (
                  <Col md={3}>
                    <Form.Label className="small fw-semibold">Category</Form.Label>
                    <Form.Select value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="all">All Categories</option>
                      <option value="action">Action</option>
                      <option value="racing">Racing</option>
                      <option value="shooting">Shooting</option>
                      <option value="puzzle">Puzzle</option>
                      <option value="arcade">Arcade</option>
                      <option value="adventure">Adventure</option>
                      <option value="sports">Sports</option>
                    </Form.Select>
                  </Col>
                ) : (
                  <Col md={5}>
                    <Form.Label className="small fw-semibold">Custom JSON Feed URL</Form.Label>
                    <Form.Control
                      type="url"
                      placeholder="https://example.com/games-feed.json"
                      value={customFeedUrl}
                      onChange={(e) => setCustomFeedUrl(e.target.value)}
                      required
                    />
                  </Col>
                )}

                <Col md={2}>
                  <Form.Label className="small fw-semibold">Count</Form.Label>
                  <Form.Select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                    <option value={10}>10 games</option>
                    <option value={20}>20 games</option>
                    <option value={40}>40 games</option>
                  </Form.Select>
                </Col>

                <Col md={provider === 'gamemonetize' ? 4 : 2} className="text-end">
                  <Button type="submit" variant="primary" className="w-100" disabled={fetchingFeed}>
                    {fetchingFeed ? (
                      <><Spinner size="sm" animation="border" className="me-1" /> Fetching...</>
                    ) : (
                      <><BsCloudDownloadFill className="me-1" /> Fetch Catalog</>
                    )}
                  </Button>
                </Col>
              </Row>
            </Form>
          </Card>

          {feedItems.length > 0 && (
            <Row className="g-3">
              {feedItems.map((item) => (
                <Col key={item.slug + item.url} xs={12} sm={6} lg={4} xl={3}>
                  <Card className="h-100 border-0 shadow-sm overflow-hidden">
                    <div className="position-relative bg-dark" style={{ aspectRatio: '16 / 10' }}>
                      {item.thumb && (
                        <img src={item.thumb} alt={item.title} className="w-100 h-100 object-fit-cover" />
                      )}
                      <Badge bg="info" text="dark" className="position-absolute top-0 start-0 m-2">
                        {item.category}
                      </Badge>
                      <Badge bg="dark" className="position-absolute top-0 end-0 m-2">
                        0 MB CDN
                      </Badge>
                    </div>
                    <Card.Body className="d-flex flex-column p-3">
                      <h6 className="fw-bold text-truncate mb-1" title={item.title}>{item.title}</h6>
                      <p className="text-muted small mb-3" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {item.description || item.instructions || 'Instant HTML5 browser game.'}
                      </p>

                      <Button
                        size="sm"
                        className="mt-auto w-100"
                        variant={item.already_imported ? 'outline-success' : 'primary'}
                        disabled={item.already_imported || importingSlug === item.slug}
                        onClick={() => handleImportFeedItem(item)}
                      >
                        {importingSlug === item.slug ? (
                          <><Spinner size="sm" animation="border" className="me-1" /> Importing &amp; Verifying...</>
                        ) : item.already_imported ? (
                          <><BsCheckCircleFill className="me-1" /> In Testing Queue</>
                        ) : (
                          <><BsPlusLg className="me-1" /> Auto-Import &amp; Verify</>
                        )}
                      </Button>
                    </Card.Body>
                  </Card>
                </Col>
              ))}
            </Row>
          )}
        </Tab>

        {/* TAB 2: REMOTE ZIP URL FETCH */}
        <Tab eventKey="zipurl" title="📦 Fetch & Clean Remote ZIP URL">
          <Card className="border-0 shadow-sm p-4">
            <h5 className="fw-bold mb-1">Import Directly from Remote .ZIP Link</h5>
            <p className="text-muted small mb-3">
              Downloads the ZIP server-side, removes bloat (<code>hts-cache</code>, <code>*.map</code>, macOS files), auto-heals Itch/audio locks, verifies assets, and queues for manual testing.
            </p>
            <Form onSubmit={handleImportRemoteZip}>
              <Row className="g-3">
                <Col md={6}>
                  <Form.Label className="small fw-semibold">Game Title *</Form.Label>
                  <Form.Control
                    required
                    placeholder="e.g. HexGL WebGL Racer"
                    value={zipForm.title}
                    onChange={(e) => setZipForm({ ...zipForm, title: e.target.value })}
                  />
                </Col>
                <Col md={6}>
                  <Form.Label className="small fw-semibold">Direct .ZIP URL *</Form.Label>
                  <Form.Control
                    type="url"
                    required
                    placeholder="https://github.com/user/repo/archive/refs/heads/main.zip"
                    value={zipForm.zipUrl}
                    onChange={(e) => setZipForm({ ...zipForm, zipUrl: e.target.value })}
                  />
                </Col>
                <Col md={4}>
                  <Form.Label className="small fw-semibold">Category</Form.Label>
                  <Form.Control
                    value={zipForm.category}
                    onChange={(e) => setZipForm({ ...zipForm, category: e.target.value })}
                  />
                </Col>
                <Col md={4}>
                  <Form.Label className="small fw-semibold">Developer / Studio</Form.Label>
                  <Form.Control
                    placeholder="e.g. Indie Open Source"
                    value={zipForm.developer}
                    onChange={(e) => setZipForm({ ...zipForm, developer: e.target.value })}
                  />
                </Col>
                <Col md={4}>
                  <Form.Label className="small fw-semibold">Thumbnail Image URL (Optional)</Form.Label>
                  <Form.Control
                    type="url"
                    placeholder="https://.../cover.png"
                    value={zipForm.thumb}
                    onChange={(e) => setZipForm({ ...zipForm, thumb: e.target.value })}
                  />
                </Col>
                <Col xs={12}>
                  <Form.Label className="small fw-semibold">Description</Form.Label>
                  <Form.Control
                    as="textarea"
                    rows={2}
                    value={zipForm.description}
                    onChange={(e) => setZipForm({ ...zipForm, description: e.target.value })}
                  />
                </Col>
              </Row>
              <Button type="submit" variant="primary" className="mt-3" disabled={zipImporting}>
                {zipImporting ? 'Downloading, Healing & Verifying...' : 'Download, Clean & Auto-Verify ZIP'}
              </Button>
            </Form>
          </Card>
        </Tab>

        {/* TAB 3: BEST RARE GAMES & ZERO STORAGE PLAYBOOK */}
        <Tab eventKey="guide" title="💎 Rare Games & Zero-Storage Guide">
          <Row className="g-3">
            <Col md={6}>
              <Card className="border-0 shadow-sm h-100 p-3">
                <h5 className="fw-bold d-flex align-items-center gap-2">
                  <BsStars className="text-warning" /> Where to Get Rare, High-Quality Games
                </h5>
                <ul className="small text-secondary mb-0 mt-2">
                  <li className="mb-2">
                    <strong>JS13kGames &amp; GitHub Open-Source HTML5:</strong> Rare, creative indie games under <strong>13 KB – 2 MB</strong> (Three.js, Canvas, procedural audio — zero bloat!).
                  </li>
                  <li className="mb-2">
                    <strong>Itch.io WebGL / Indie Gems:</strong> Export or download rare indie releases; our Auto-Healer automatically strips <code>htmlgame.js</code> hotlink locks.
                  </li>
                  <li className="mb-2">
                    <strong>Pico-8 &amp; Godot Lightweight HTML5:</strong> Export ultra-compact pixel/arcade hits (typically 1–5 MB total).
                  </li>
                  <li>
                    <strong>GameMonetize / Partner CDN Feeds:</strong> Use Tab 1 (Auto-Fetch) for instant zero-storage catalog scaling.
                  </li>
                </ul>
              </Card>
            </Col>

            <Col md={6}>
              <Card className="border-0 shadow-sm h-100 p-3">
                <h5 className="fw-bold d-flex align-items-center gap-2">
                  <BsHddStackFill className="text-success" /> How Storage Stays Tiny Automatically
                </h5>
                <ul className="small text-secondary mb-3 mt-2">
                  <li className="mb-1">
                    <strong>Hybrid CDN Strategy:</strong> Heavy 3D Unity games (50–200MB) run via <strong>External Embed / CDN URL</strong> using <code>0 MB</code> VPS disk!
                  </li>
                  <li className="mb-1">
                    <strong>Auto-Bloat Stripper:</strong> Every ZIP uploaded automatically deletes <code>hts-cache/</code>, <code>__MACOSX/</code>, <code>*.map</code> source maps, and broken stub folders.
                  </li>
                  <li>
                    <strong>3-Step Pipeline:</strong> Auto-Heal + Auto-Verify (headers, entry HTML, asset check, disk size) runs first &rarr; you only manually test games marked <code>Verified ✓</code>!
                  </li>
                </ul>
                <div className="p-2 bg-light rounded border">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="small fw-semibold">HTTrack Scan Rule (Skips unused bloat):</span>
                    <Button size="sm" variant="outline-secondary" className="py-0 px-2" onClick={copyRule}>
                      {copied ? <><BsCheck2 /> Copied</> : <><BsClipboard /> Copy</>}
                    </Button>
                  </div>
                  <code className="small d-block text-break">{HTTRACK_SCAN_RULE}</code>
                </div>
              </Card>
            </Col>
          </Row>
        </Tab>
      </Tabs>
    </div>
  );
};

export default SourcesPage;
