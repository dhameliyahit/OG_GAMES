import React, { useState, useEffect } from 'react';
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
  BsClipboard,
  BsCheck2,
  BsPlusLg,
  BsCheckCircleFill,
  BsHddStackFill,
  BsStars,
  BsLink45Deg,
  BsTagFill,
  BsMagic,
} from 'react-icons/bs';
import {
  previewAutoFetch,
  importAutoFetchGame,
  extractUrlMetadata,
  getCategories,
  syncOnlineGamesCategories,
} from '../services/api';

const HTTRACK_SCAN_RULE = '+*.png +*.jpg +*.jpeg +*.webp +*.svg +*.css +*.js +*.json +*.mp3 +*.ogg +*.wav +*.wasm +*.data';

const SourcesPage = () => {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [dbCategories, setDbCategories] = useState([]);

  // Tab 1: Auto-Fetch Feed State
  const [provider, setProvider] = useState('onlinegames');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [count, setCount] = useState(20);
  const [customFeedUrl, setCustomFeedUrl] = useState('');
  const [feedItems, setFeedItems] = useState([]);
  const [fetchingFeed, setFetchingFeed] = useState(false);
  const [importingSlugs, setImportingSlugs] = useState({});
  const [syncingCats, setSyncingCats] = useState(false);
  const [enrichOnlineGames, setEnrichOnlineGames] = useState(true);
  const [autoCreateCats, setAutoCreateCats] = useState(true);
  const [batchProgress, setBatchProgress] = useState(null);
  const [feedMessage, setFeedMessage] = useState(null);

  // Tab 2: Extract from Any Game URL State
  const [extractUrl, setExtractUrl] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractedForm, setExtractedForm] = useState(null);
  const [savingExtracted, setSavingExtracted] = useState(false);

  // Tab 3: Remote ZIP URL Import State
  const [zipForm, setZipForm] = useState({
    title: '',
    zipUrl: '',
    thumb: '',
    tags: '',
    developer: '',
    description: '',
    category_ids: [],
  });
  const [zipImporting, setZipImporting] = useState(false);

  const loadCategories = async () => {
    try {
      const cats = await getCategories();
      setDbCategories(cats);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    loadCategories();
    const handleFocus = () => loadCategories();
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, []);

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
      await loadCategories();
      const res = await previewAutoFetch({
        provider,
        category,
        count,
        search,
        feedUrl: customFeedUrl,
      });
      setFeedItems(res.items || []);
      if ((res.items || []).length === 0) {
        setFeedMessage({ variant: 'warning', text: 'No games matched this source/filter. Try "All Categories" or clear search.' });
      }
    } catch (err) {
      setFeedMessage({
        variant: 'danger',
        text: err.response?.data?.message || err.message || 'Could not fetch catalog.',
      });
    } finally {
      setFetchingFeed(false);
    }
  };

  const toggleItemCategory = (itemIdx, catId) => {
    setFeedItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== itemIdx) return item;
        const curr = item.matched_category_ids || [];
        const nextIds = curr.includes(catId) ? curr.filter((x) => x !== catId) : [...curr, catId];
        return { ...item, matched_category_ids: nextIds };
      })
    );
  };

  const handleImportFeedItem = async (item, forceMode = null) => {
    setImportingSlugs((prev) => ({ ...prev, [item.slug]: true }));
    try {
      setFeedMessage(null);
      const mode = forceMode || item.preferred_mode || 'embed';
      const res = await importAutoFetchGame({
        mode,
        ...item,
        category_ids: item.matched_category_ids || [],
        enrich: enrichOnlineGames,
        auto_create_categories: autoCreateCats,
      });
      setFeedItems((prev) =>
        prev.map((x) =>
          x.slug === item.slug
            ? { ...x, already_imported: true, imported_status: res.verification?.verification_status }
            : x
        )
      );
      loadCategories();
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
      setImportingSlugs((prev) => {
        const next = { ...prev };
        delete next[item.slug];
        return next;
      });
    }
  };

  const handleSyncOnlineGamesCategories = async () => {
    try {
      setSyncingCats(true);
      setFeedMessage(null);
      const res = await syncOnlineGamesCategories();
      if (Array.isArray(res.categories)) {
        setDbCategories(res.categories);
      } else {
        await loadCategories();
      }
      setFeedMessage({ variant: 'success', text: res.message });
    } catch (err) {
      setFeedMessage({
        variant: 'danger',
        text: err.response?.data?.message || err.message || 'Category sync failed.',
      });
    } finally {
      setSyncingCats(false);
    }
  };

  const handleImportAllVisible = async () => {
    const pending = feedItems.filter((x) => !x.already_imported);
    if (pending.length === 0) return;

    let okCount = 0;
    let failCount = 0;
    setBatchProgress({ done: 0, total: pending.length });

    for (let i = 0; i < pending.length; i++) {
      const item = pending[i];
      setImportingSlugs((prev) => ({ ...prev, [item.slug]: true }));
      try {
        const mode = item.preferred_mode || 'embed';
        const res = await importAutoFetchGame({
          mode,
          ...item,
          category_ids: item.matched_category_ids || [],
          enrich: enrichOnlineGames,
          auto_create_categories: autoCreateCats,
        });
        okCount += 1;
        setFeedItems((prev) =>
          prev.map((x) =>
            x.slug === item.slug
              ? { ...x, already_imported: true, imported_status: res.verification?.verification_status }
              : x
          )
        );
      } catch {
        failCount += 1;
      } finally {
        setImportingSlugs((prev) => {
          const next = { ...prev };
          delete next[item.slug];
          return next;
        });
        setBatchProgress({ done: i + 1, total: pending.length });
      }
    }

    await loadCategories();
    setBatchProgress(null);
    setFeedMessage({
      variant: failCount > 0 ? 'warning' : 'success',
      text: `Batch import finished: ${okCount} added to Testing queue${failCount > 0 ? `, ${failCount} skipped/failed` : ''}.`,
    });
  };

  const handleExtractUrl = async (e) => {
    e.preventDefault();
    try {
      setExtracting(true);
      setFeedMessage(null);
      const res = await extractUrlMetadata(extractUrl);
      const d = res.extracted;
      setExtractedForm({
        title: d.title,
        description: d.description,
        thumb: d.thumb,
        url: d.url,
        tags: d.tags,
        developer: d.developer,
        source_provider: d.source_provider || 'Extracted URL',
        iframe_blocked: d.iframe_blocked,
        category_ids: d.matched_category_ids || [],
      });
      if (d.iframe_blocked && d.ad_wrapper_detected) {
        setFeedMessage({
          variant: 'warning',
          text: 'Warning: This page blocks iframes AND injects external ad-network scripts (wgplayer/ads). Use clean embed URLs or ZIPs to protect AdSense compliance.',
        });
      } else if (d.iframe_blocked) {
        setFeedMessage({
          variant: 'warning',
          text: 'Notice: This site sends X-Frame-Options/CSP headers that may block iframe play. You may prefer downloading its ZIP package instead.',
        });
      } else if (d.ad_wrapper_detected) {
        setFeedMessage({
          variant: 'warning',
          text: 'Ad-Wrapper Notice: This URL contains third-party ad network scripts. To prevent duplicate/conflicting ads on OG Gamz, prefer direct game ZIPs or clean game embeds.',
        });
      }
    } catch (err) {
      setFeedMessage({
        variant: 'danger',
        text: err.response?.data?.message || err.message,
      });
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveExtracted = async (e) => {
    e.preventDefault();
    if (!extractedForm) return;
    try {
      setSavingExtracted(true);
      const res = await importAutoFetchGame({
        mode: 'embed',
        ...extractedForm,
      });
      setFeedMessage({
        variant: res.verification?.verification_status === 'failed' ? 'warning' : 'success',
        text: res.message,
      });
      setExtractedForm(null);
      setExtractUrl('');
    } catch (err) {
      setFeedMessage({
        variant: 'danger',
        text: err.response?.data?.message || err.message,
      });
    } finally {
      setSavingExtracted(false);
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
      setZipForm({ title: '', zipUrl: '', thumb: '', tags: '', developer: '', description: '', category_ids: [] });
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
          <h3 className="fw-bold mb-1">Auto-Fetch &amp; Multi-Source Importer</h3>
          <p className="text-muted mb-0">
            Import from multiple catalogs or URLs with automatic multi-category matching &amp; pre-test verification.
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
        {/* TAB 1: MULTI-SOURCE AUTO-FETCH CATALOG */}
        <Tab eventKey="autofetch" title="⚡ Auto-Fetch Catalogs">
          <Card className="border-0 shadow-sm p-3 mb-3">
            <Form onSubmit={handleFetchFeed}>
              <Row className="g-2 align-items-end">
                <Col md={3}>
                  <Form.Label className="small fw-semibold">Source Provider</Form.Label>
                  <Form.Select value={provider} onChange={(e) => setProvider(e.target.value)}>
                    <option value="onlinegames">OnlineGames.io Catalog (300+ Games, 0 MB)</option>
                    <option value="gamemonetize">GameMonetize Feed (0 MB CDN)</option>
                    <option value="github_js13k">GitHub JS13k Open-Source (&lt;1 MB ZIP / Live)</option>
                    <option value="custom_json">Custom JSON Feed URL</option>
                  </Form.Select>
                </Col>

                {provider === 'custom_json' ? (
                  <Col md={4}>
                    <Form.Label className="small fw-semibold">Custom JSON Feed URL</Form.Label>
                    <Form.Control
                      type="url"
                      placeholder="https://example.com/games-feed.json"
                      value={customFeedUrl}
                      onChange={(e) => setCustomFeedUrl(e.target.value)}
                      required
                    />
                  </Col>
                ) : (
                  <Col md={3}>
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <Form.Label className="small fw-semibold mb-0">Filter by Category</Form.Label>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none"
                        style={{ fontSize: '11px' }}
                        onClick={loadCategories}
                      >
                        ↻ Refresh
                      </button>
                    </div>
                    <Form.Select value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="all">All Categories</option>
                      {dbCategories.map((c) => (
                        <option key={c.id} value={c.slug}>{c.name}</option>
                      ))}
                    </Form.Select>
                  </Col>
                )}

                <Col md={provider === 'custom_json' ? 2 : 3}>
                  <Form.Label className="small fw-semibold">Keyword</Form.Label>
                  <Form.Control
                    placeholder="e.g. car, drift, shooter"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </Col>

                <Col md={1}>
                  <Form.Label className="small fw-semibold">Limit</Form.Label>
                  <Form.Select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                    <option value={12}>12</option>
                    <option value={24}>24</option>
                    <option value={48}>48</option>
                    <option value={100}>100</option>
                    <option value={300}>300</option>
                  </Form.Select>
                </Col>

                <Col md={2}>
                  <Button type="submit" variant="primary" className="w-100" disabled={fetchingFeed}>
                    {fetchingFeed ? (
                      <><Spinner size="sm" animation="border" className="me-1" /> Loading</>
                    ) : (
                      <><BsCloudDownloadFill className="me-1" /> Fetch</>
                    )}
                  </Button>
                </Col>
              </Row>

              {provider === 'onlinegames' && (
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 pt-2 border-top">
                  <div className="d-flex flex-wrap gap-3 align-items-center">
                    <Form.Check
                      type="switch"
                      id="enrich-onlinegames-switch"
                      label={<span className="small">Enrich full page data (Developer, Controls, Release Date, Description)</span>}
                      checked={enrichOnlineGames}
                      onChange={(e) => setEnrichOnlineGames(e.target.checked)}
                    />
                    <Form.Check
                      type="switch"
                      id="autocreate-cats-switch"
                      label={<span className="small">Auto-create &amp; link missing OnlineGames.io categories</span>}
                      checked={autoCreateCats}
                      onChange={(e) => setAutoCreateCats(e.target.checked)}
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline-primary"
                    disabled={syncingCats}
                    onClick={handleSyncOnlineGamesCategories}
                  >
                    {syncingCats ? (
                      <><Spinner size="sm" animation="border" className="me-1" /> Syncing Categories...</>
                    ) : (
                      <><BsTagFill className="me-1" /> Sync OnlineGames.io Categories</>
                    )}
                  </Button>
                </div>
              )}
            </Form>
          </Card>

          {feedItems.length > 0 && (
            <>
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <span className="small text-muted fw-semibold">
                  Showing {feedItems.length} catalog games ({feedItems.filter((x) => !x.already_imported).length} new)
                </span>
                {feedItems.some((x) => !x.already_imported) && (
                  <Button
                    size="sm"
                    variant="success"
                    disabled={Boolean(batchProgress)}
                    onClick={handleImportAllVisible}
                  >
                    {batchProgress ? (
                      <><Spinner size="sm" animation="border" className="me-1" /> Importing {batchProgress.done}/{batchProgress.total}...</>
                    ) : (
                      <><BsPlusLg className="me-1" /> Import All Visible ({feedItems.filter((x) => !x.already_imported).length})</>
                    )}
                  </Button>
                )}
              </div>
              <Row className="g-3">
              {feedItems.map((item, idx) => (
                <Col key={item.slug + (item.url || item.zip_url)} xs={12} sm={6} lg={4} xl={3}>
                  <Card className="h-100 border-0 shadow-sm overflow-hidden">
                    <div className="position-relative bg-dark" style={{ aspectRatio: '16 / 10' }}>
                      {item.thumb && (
                        <img src={item.thumb} alt={item.title} className="w-100 h-100 object-fit-cover" />
                      )}
                      <Badge bg="primary" className="position-absolute top-0 start-0 m-2">
                        {item.source_provider || provider}
                      </Badge>
                      <Badge bg="dark" className="position-absolute top-0 end-0 m-2">
                        {item.preferred_mode === 'zip_url' ? 'Lightweight ZIP' : '0 MB CDN'}
                      </Badge>
                    </div>
                    <Card.Body className="d-flex flex-column p-3">
                      <h6 className="fw-bold text-truncate mb-1" title={item.title}>{item.title}</h6>
                      <p className="text-muted small mb-2" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {item.description || item.instructions || 'Instant HTML5 browser game.'}
                      </p>

                      {/* Smart Auto-Matched Multi-Category Selector */}
                      <div className="mb-3">
                        <div className="small text-secondary fw-semibold mb-1" style={{ fontSize: '11px' }}>
                          Matched Categories (click to toggle):
                        </div>
                        <div className="d-flex flex-wrap gap-1">
                          {dbCategories.map((cat) => {
                            const active = (item.matched_category_ids || []).includes(cat.id);
                            return (
                              <Badge
                                key={cat.id}
                                role="button"
                                bg={active ? 'primary' : 'light'}
                                text={active ? undefined : 'dark'}
                                className={`border fw-normal ${active ? '' : 'opacity-75'}`}
                                style={{ fontSize: '10.5px' }}
                                onClick={() => toggleItemCategory(idx, cat.id)}
                              >
                                {cat.name} {active && '✓'}
                              </Badge>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-auto d-flex flex-column gap-1">
                        <Button
                          size="sm"
                          className="w-100"
                          variant={item.already_imported ? 'outline-success' : 'primary'}
                          disabled={item.already_imported || Boolean(importingSlugs[item.slug])}
                          onClick={() => handleImportFeedItem(item)}
                        >
                          {importingSlugs[item.slug] ? (
                            <><Spinner size="sm" animation="border" className="me-1" /> Importing...</>
                          ) : item.already_imported ? (
                            <><BsCheckCircleFill className="me-1" /> Added to Testing</>
                          ) : (
                            <><BsPlusLg className="me-1" /> Auto-Import &amp; Verify</>
                          )}
                        </Button>
                        {item.zip_url && item.preferred_mode === 'embed' && !item.already_imported && (
                          <Button
                            size="sm"
                            variant="outline-secondary"
                            className="w-100 py-0"
                            style={{ fontSize: '11px' }}
                            disabled={Boolean(importingSlugs[item.slug])}
                            onClick={() => handleImportFeedItem(item, 'zip_url')}
                          >
                            Or Download as Cleaned ZIP
                          </Button>
                        )}
                      </div>
                    </Card.Body>
                  </Card>
                </Col>
              ))}
            </Row>
            </>
          )}
        </Tab>

        {/* TAB 2: SMART URL METADATA EXTRACTOR */}
        <Tab eventKey="extracturl" title="🔗 Extract from Any URL">
          <Card className="border-0 shadow-sm p-4 mb-3">
            <h5 className="fw-bold mb-1 d-flex align-items-center gap-2">
              <BsLink45Deg className="text-primary" /> Semi-Automatic URL Metadata Extractor
            </h5>
            <p className="text-muted small mb-3">
              Paste any HTML5 game URL or Itch.io/GitHub Pages game link. We extract Title, Description, Thumbnail, Tags, auto-match your DB categories, and check iframe headers automatically.
            </p>
            <Form onSubmit={handleExtractUrl}>
              <Row className="g-2">
                <Col md={9}>
                  <Form.Control
                    type="url"
                    required
                    placeholder="https://example.com/my-html5-game/"
                    value={extractUrl}
                    onChange={(e) => setExtractUrl(e.target.value)}
                  />
                </Col>
                <Col md={3}>
                  <Button type="submit" variant="primary" className="w-100" disabled={extracting}>
                    {extracting ? 'Extracting...' : <><BsMagic className="me-1" /> Auto-Extract Details</>}
                  </Button>
                </Col>
              </Row>
            </Form>

            {extractedForm && (
              <Form onSubmit={handleSaveExtracted} className="mt-4 pt-3 border-top">
                <Row className="g-3">
                  <Col md={6}>
                    <Form.Label className="small fw-semibold">Title *</Form.Label>
                    <Form.Control
                      required
                      value={extractedForm.title}
                      onChange={(e) => setExtractedForm({ ...extractedForm, title: e.target.value })}
                    />
                  </Col>
                  <Col md={6}>
                    <Form.Label className="small fw-semibold">Playable / Embed URL *</Form.Label>
                    <Form.Control
                      required
                      type="url"
                      value={extractedForm.url}
                      onChange={(e) => setExtractedForm({ ...extractedForm, url: e.target.value })}
                    />
                  </Col>
                  <Col md={6}>
                    <Form.Label className="small fw-semibold">Matched Categories (Multi-Select)</Form.Label>
                    <div className="p-2 border rounded bg-light d-flex flex-wrap gap-1">
                      {dbCategories.map((cat) => {
                        const active = (extractedForm.category_ids || []).includes(cat.id);
                        return (
                          <Button
                            key={cat.id}
                            type="button"
                            size="sm"
                            variant={active ? 'primary' : 'outline-secondary'}
                            className="rounded-pill py-0 px-2"
                            style={{ fontSize: '12px' }}
                            onClick={() => {
                              const curr = extractedForm.category_ids || [];
                              setExtractedForm({
                                ...extractedForm,
                                category_ids: active ? curr.filter((x) => x !== cat.id) : [...curr, cat.id],
                              });
                            }}
                          >
                            <BsTagFill size={10} className="me-1" />
                            {cat.name} {active && '✓'}
                          </Button>
                        );
                      })}
                    </div>
                  </Col>
                  <Col md={6}>
                    <Form.Label className="small fw-semibold">Thumbnail Image URL</Form.Label>
                    <div className="d-flex gap-2 align-items-center">
                      {extractedForm.thumb && (
                        <img
                          src={extractedForm.thumb}
                          alt="Extracted cover"
                          style={{ width: '56px', height: '42px', objectFit: 'cover', borderRadius: '6px' }}
                        />
                      )}
                      <Form.Control
                        value={extractedForm.thumb}
                        onChange={(e) => setExtractedForm({ ...extractedForm, thumb: e.target.value })}
                      />
                    </div>
                  </Col>
                  <Col xs={12}>
                    <Form.Label className="small fw-semibold">Description</Form.Label>
                    <Form.Control
                      as="textarea"
                      rows={2}
                      value={extractedForm.description}
                      onChange={(e) => setExtractedForm({ ...extractedForm, description: e.target.value })}
                    />
                  </Col>
                </Row>
                <Button type="submit" variant="success" className="mt-3" disabled={savingExtracted}>
                  {savingExtracted ? 'Saving...' : 'Import, Auto-Verify & Queue for Test'}
                </Button>
              </Form>
            )}
          </Card>
        </Tab>

        {/* TAB 3: REMOTE ZIP URL FETCH */}
        <Tab eventKey="zipurl" title="📦 Remote ZIP URL">
          <Card className="border-0 shadow-sm p-4">
            <h5 className="fw-bold mb-1">Import Directly from Remote .ZIP Link</h5>
            <p className="text-muted small mb-3">
              Downloads the ZIP server-side, removes bloat (<code>hts-cache</code>, <code>*.map</code>, macOS files), auto-heals Itch/audio locks, auto-matches categories, and verifies assets.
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
                  <Form.Label className="small fw-semibold">Developer / Studio</Form.Label>
                  <Form.Control
                    placeholder="e.g. Indie Open Source"
                    value={zipForm.developer}
                    onChange={(e) => setZipForm({ ...zipForm, developer: e.target.value })}
                  />
                </Col>
                <Col md={4}>
                  <Form.Label className="small fw-semibold">Tags</Form.Label>
                  <Form.Control
                    placeholder="e.g. racing, 3d, webgl"
                    value={zipForm.tags}
                    onChange={(e) => setZipForm({ ...zipForm, tags: e.target.value })}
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
                  <Form.Label className="small fw-semibold">Categories (Leave unselected to Auto-Match)</Form.Label>
                  <div className="p-2 border rounded bg-light d-flex flex-wrap gap-1">
                    {dbCategories.map((cat) => {
                      const active = (zipForm.category_ids || []).includes(cat.id);
                      return (
                        <Button
                          key={cat.id}
                          type="button"
                          size="sm"
                          variant={active ? 'primary' : 'outline-secondary'}
                          className="rounded-pill py-0 px-2"
                          style={{ fontSize: '12px' }}
                          onClick={() => {
                            const curr = zipForm.category_ids || [];
                            setZipForm({
                              ...zipForm,
                              category_ids: active ? curr.filter((x) => x !== cat.id) : [...curr, cat.id],
                            });
                          }}
                        >
                          {cat.name} {active && '✓'}
                        </Button>
                      );
                    })}
                  </div>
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

        {/* TAB 4: RARE GAMES & ZERO STORAGE GUIDE */}
        <Tab eventKey="guide" title="💎 Best Sources & Storage Guide">
          <Row className="g-3">
            <Col md={6}>
              <Card className="border-0 shadow-sm h-100 p-3">
                <h5 className="fw-bold d-flex align-items-center gap-2">
                  <BsStars className="text-warning" /> Multi-Source Publishing Strategy
                </h5>
                <ul className="small text-secondary mb-0 mt-2">
                  <li className="mb-2">
                    <strong>OnlineGames.io &amp; GameMonetize Feeds:</strong> Instant playable embeds (0 MB VPS storage) with rich tags that automatically map to multiple categories in your database.
                  </li>
                  <li className="mb-2">
                    <strong>GitHub JS13k &amp; Indie HTML5:</strong> Rare creative games (&lt; 13 KB – 1 MB) downloadable straight from GitHub ZIP archives.
                  </li>
                  <li className="mb-2">
                    <strong>Direct URL Extractor:</strong> Paste any Itch.io or HTML5 game link in Tab 2 to auto-fill Title, Description, Cover, Tags, and Matched Categories.
                  </li>
                  <li>
                    <strong>Itch.io / WinHTTrack ZIP Upload:</strong> Upload local builds anytime via Games &rarr; Add New Game; Auto-Healer strips hotlink locks and HTTrack bloat.
                  </li>
                </ul>
              </Card>
            </Col>

            <Col md={6}>
              <Card className="border-0 shadow-sm h-100 p-3">
                <h5 className="fw-bold d-flex align-items-center gap-2">
                  <BsHddStackFill className="text-success" /> Zero Storage Bloat &amp; Accuracy
                </h5>
                <ul className="small text-secondary mb-3 mt-2">
                  <li className="mb-1">
                    <strong>Smart Multi-Category Matcher:</strong> Automatically matches your newly created Admin categories (like <em>Car Games</em>, <em>Multiplayer</em>, <em>Horror</em>) using synonyms + keywords so every game lands in all right categories.
                  </li>
                  <li className="mb-1">
                    <strong>Auto-Bloat Stripper:</strong> Every ZIP automatically removes <code>hts-cache/</code>, <code>__MACOSX/</code>, <code>*.map</code>, and stub redirect folders.
                  </li>
                </ul>
                <div className="p-2 bg-light rounded border">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="small fw-semibold">HTTrack Scan Rule:</span>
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
