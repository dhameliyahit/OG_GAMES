import React, { useState, useEffect, useMemo } from 'react';
import {
  Table,
  Button,
  Badge,
  Modal,
  Form,
  Alert,
  Spinner,
  ButtonGroup,
  Row,
  Col,
  Card,
  InputGroup,
} from 'react-bootstrap';
import {
  BsPlusLg,
  BsController,
  BsCheckCircle,
  BsTrash,
  BsPencilSquare,
  BsStarFill,
  BsGrid3X3GapFill,
  BsListUl,
  BsSearch,
  BsPlayFill,
  BsShieldCheck,
  BsExclamationTriangleFill,
  BsWrenchAdjustableCircleFill,
  BsMagic,
  BsHeartFill,
  BsTagsFill,
  BsStars,
} from 'react-icons/bs';
import {
  getGames,
  getCategories,
  createCategory,
  uploadGame,
  updateGame,
  updateGameStatus,
  healGame,
  verifyGame,
  getIssues,
  updateIssue,
  deleteGame,
  upgradeAllGamesSeo,
  bulkGamesAction,
  runAdsenseCleanup,
  getBackendUrl,
} from '../services/api';
import GameFormFields from '../components/GameFormFields';

const EMPTY_FORM = {
  title: '',
  categoryIds: [],
  description: '',
  developer: '',
  release_date: '',
  game_engine: 'HTML5 / Canvas',
  platforms: 'Browser (Desktop, Mobile, Tablet)',
  orientation: 'Landscape',
  tags: '',
  controls: [],
  source_type: 'zip',
  source_provider: '',
  source_url: '',
  plays_count: 0,
  likes_count: 0,
  is_featured: false,
};

const countWords = (text) =>
  String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

const renderSeoBadge = (game) => {
  const words = countWords(game.description);
  if (words >= 130) {
    return (
      <Badge bg="success-subtle" text="success" className="border border-success-subtle fw-normal">
        SEO {words}w
      </Badge>
    );
  }
  return (
    <Badge bg="warning" text="dark" title="Description under 130 words — select and run Complete & Improve or SEO Upgrade">
      Thin {words}w
    </Badge>
  );
};

const parseControls = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const appendMetadataToFormData = (formData, form) => {
  const cleanControls = (form.controls || []).filter((c) => c.keys?.trim() || c.action?.trim());
  formData.append('title', form.title.trim());
  formData.append('category_ids', form.categoryIds.join(','));
  formData.append('description', form.description || '');
  formData.append('developer', form.developer || '');
  formData.append('release_date', form.release_date || '');
  formData.append('game_engine', form.game_engine || 'HTML5 / Canvas');
  formData.append('platforms', form.platforms || 'Browser (Desktop, Mobile, Tablet)');
  formData.append('orientation', form.orientation || 'Landscape');
  formData.append('tags', form.tags || '');
  formData.append('controls', JSON.stringify(cleanControls));
  formData.append('source_type', form.source_type || 'zip');
  if (form.source_provider) formData.append('source_provider', form.source_provider);
  formData.append('source_url', form.source_url || '');
  if (form.game_path) formData.append('game_path', form.game_path.trim());
  formData.append('plays_count', String(Number(form.plays_count) || 0));
  formData.append('likes_count', String(Number(form.likes_count) || 0));
  formData.append('is_featured', form.is_featured ? '1' : '0');
};

const statusBadge = (status) => {
  if (status === 'published') return <Badge bg="success">Live</Badge>;
  if (status === 'testing') return <Badge bg="warning" text="dark">Testing</Badge>;
  if (status === 'draft') return <Badge bg="secondary">Draft</Badge>;
  return <Badge bg="dark">{status}</Badge>;
};

const formatSizeKb = (kb, sourceType) => {
  if (sourceType === 'embed') return '0 MB CDN';
  const num = Number(kb || 0);
  if (num >= 1024) return `${(num / 1024).toFixed(1)} MB`;
  return `${num} KB`;
};

const renderVerifyBadge = (game, onInspect) => {
  const v = game.verification_status || 'pending';
  if (v === 'verified') {
    return (
      <Badge bg="success" role="button" onClick={() => onInspect(game)} title="Passed automated verification checks">
        Auto-Verified ✓
      </Badge>
    );
  }
  if (v === 'failed') {
    return (
      <Badge bg="danger" role="button" onClick={() => onInspect(game)} title="Failed automated verification check">
        Verify Failed ✗
      </Badge>
    );
  }
  if (v === 'warning') {
    return (
      <Badge bg="warning" text="dark" role="button" onClick={() => onInspect(game)} title="Verification warnings">
        Verify Warn
      </Badge>
    );
  }
  return null;
};

const renderHealthBadge = (game, onInspect) => {
  const openCount = Number(game.open_issues_count || 0);
  const fixedCount = Number(game.fixed_issues_count || 0);
  if (openCount > 0 || game.health_status === 'needs_fix') {
    return (
      <Badge
        bg="danger"
        role="button"
        onClick={() => onInspect(game)}
        className="d-inline-flex align-items-center gap-1"
        title="Click to inspect issues and fixes"
      >
        <BsExclamationTriangleFill size={10} /> Needs Fix ({openCount || 1})
      </Badge>
    );
  }
  if (fixedCount > 0 || game.health_status === 'healed') {
    return (
      <Badge
        bg="info"
        text="dark"
        role="button"
        onClick={() => onInspect(game)}
        className="d-inline-flex align-items-center gap-1"
        title="Click to inspect auto-healed fixes"
      >
        <BsShieldCheck size={11} /> Healed ({fixedCount})
      </Badge>
    );
  }
  return (
    <Badge
      bg="light"
      text="success"
      role="button"
      onClick={() => onInspect(game)}
      className="border border-success-subtle d-inline-flex align-items-center gap-1"
      title="Click to scan or view diagnostics"
    >
      <BsShieldCheck size={11} /> Healthy
    </Badge>
  );
};

const GamesPage = () => {
  const [games, setGames] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusBusyIds, setStatusBusyIds] = useState({});
  const [deleteBusyIds, setDeleteBusyIds] = useState({});
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterSource, setFilterSource] = useState('all');
  const [filterSeo, setFilterSeo] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
  const [toastMsg, setToastMsg] = useState(null);

  // Upload Game Modal State
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadForm, setUploadForm] = useState(EMPTY_FORM);
  const [thumbnailFile, setThumbnailFile] = useState(null);
  const [zipFile, setZipFile] = useState(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  // Edit Game Modal State
  const [editingGame, setEditingGame] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [editThumbFile, setEditThumbFile] = useState(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState('');
  const [editSuccess, setEditSuccess] = useState('');

  // Quick Add Category Modal
  const [catTargetModal, setCatTargetModal] = useState('upload');
  const [showAddCatModal, setShowAddCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [catError, setCatError] = useState('');
  const [catSubmitting, setCatSubmitting] = useState(false);

  // Play/Test Modal State
  const [testingGame, setTestingGame] = useState(null);

  // Per-Game Diagnostics / Issues Modal State
  const [inspectGame, setInspectGame] = useState(null);
  const [inspectIssues, setInspectIssues] = useState([]);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [healingGameId, setHealingGameId] = useState(null);
  const [seoUpgradingAll, setSeoUpgradingAll] = useState(false);
  const [adsenseCleanupBusy, setAdsenseCleanupBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [bulkLikesAmount, setBulkLikesAmount] = useState(25);

  const handleAdsenseCleanup = async () => {
    if (
      !window.confirm(
        'Run AdSense Policy & Content Cleanup across ALL games?\n\nThis will:\n• Remove non-bus games from Bus Games\n• Merge duplicate categories & remove GTA/Minecraft risk tags\n• Rewrite copied descriptions cleanly for OG Gamz\n• Move GTA/Minecraft/CS trademark-risk titles to Testing'
      )
    ) {
      return;
    }
    try {
      setAdsenseCleanupBusy(true);
      const res = await runAdsenseCleanup({ rewriteThinOnly: true, pauseTrademarkRisk: true });
      notify(res.message || 'AdSense cleanup completed!', 'success');
      await fetchData({ silent: true });
    } catch (err) {
      notify('AdSense cleanup failed: ' + (err.response?.data?.message || err.message), 'danger');
    } finally {
      setAdsenseCleanupBusy(false);
    }
  };

  const handleBatchSeoUpgrade = async () => {
    try {
      setSeoUpgradingAll(true);
      const res = await upgradeAllGamesSeo(false);
      notify(res.message || 'Auto-SEO batch upgrade complete!', 'success');
      await fetchData({ silent: true });
    } catch (err) {
      notify('Auto-SEO upgrade failed: ' + (err.response?.data?.message || err.message), 'danger');
    } finally {
      setSeoUpgradingAll(false);
    }
  };

  const openDiagnostics = async (game) => {
    setInspectGame(game);
    setInspectLoading(true);
    try {
      const res = await getIssues({ gameId: game.id });
      setInspectIssues(res.issues || []);
    } catch {
      setInspectIssues([]);
    } finally {
      setInspectLoading(false);
    }
  };

  const handleHealGame = async (game) => {
    try {
      setHealingGameId(game.id);
      const res = await healGame(game.id);
      notify(res.message || 'Scan & Auto-Heal completed.', 'info');
      await fetchData({ silent: true });
      if (res.game && testingGame?.id === game.id) {
        setTestingGame(res.game);
      }
      if (res.game && inspectGame?.id === game.id) {
        setInspectGame(res.game);
        const iss = await getIssues({ gameId: game.id });
        setInspectIssues(iss.issues || []);
      }
    } catch (err) {
      notify('Heal failed: ' + (err.response?.data?.message || err.message), 'danger');
    } finally {
      setHealingGameId(null);
    }
  };

  const handleResolveIssue = async (issueId) => {
    try {
      await updateIssue(issueId, { status: 'resolved' });
      if (inspectGame) {
        const iss = await getIssues({ gameId: inspectGame.id });
        setInspectIssues(iss.issues || []);
      }
      await fetchData({ silent: true });
    } catch (err) {
      notify('Failed to resolve issue: ' + err.message, 'danger');
    }
  };

  const notify = (text, variant = 'success') => {
    setToastMsg({ text, variant });
    setTimeout(() => setToastMsg(null), 3200);
  };

  const fetchData = async ({ silent = false } = {}) => {
    try {
      if (!silent && games.length === 0) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      const [gamesData, catsData] = await Promise.all([
        getGames(filterStatus),
        getCategories(),
      ]);
      setGames(gamesData);
      setCategories(catsData);
    } catch (err) {
      console.error('Failed to load data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [filterStatus]);

  const availableSources = useMemo(() => {
    const counts = {};
    games.forEach((g) => {
      const label = g.source_provider || g.source_type || 'Direct ZIP Upload';
      counts[label] = (counts[label] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [games]);

  const filteredGames = useMemo(() => {
    return games.filter((g) => {
      if (filterCategory !== 'all') {
        const ids = (g.category_ids || '').split(',').map((s) => s.trim());
        if (!ids.includes(String(filterCategory))) return false;
      }
      if (filterSource !== 'all') {
        const srcLabel = g.source_provider || g.source_type || 'Direct ZIP Upload';
        if (srcLabel !== filterSource) return false;
      }
      if (filterSeo === 'thin') {
        if (countWords(g.description) >= 130) return false;
      } else if (filterSeo === 'ready') {
        if (countWords(g.description) < 130) return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matches =
          g.title?.toLowerCase().includes(q) ||
          g.slug?.toLowerCase().includes(q) ||
          g.tags?.toLowerCase().includes(q) ||
          g.developer?.toLowerCase().includes(q) ||
          g.source_provider?.toLowerCase().includes(q) ||
          g.source_url?.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [games, filterCategory, filterSource, filterSeo, searchTerm]);

  const isAllFilteredSelected =
    filteredGames.length > 0 && filteredGames.every((g) => selectedIds.includes(g.id));

  const toggleSelectId = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    if (isAllFilteredSelected) {
      const visibleSet = new Set(filteredGames.map((g) => g.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filteredGames.map((g) => g.id)]);
      setSelectedIds([...merged]);
    }
  };

  const handleBulkAction = async (action, extra = {}) => {
    if (selectedIds.length === 0) return;
    if (
      action === 'delete' &&
      !window.confirm(`Permanently delete ${selectedIds.length} selected game(s) and their files?`)
    ) {
      return;
    }

    try {
      setBulkBusy(true);
      const res = await bulkGamesAction(selectedIds, action, extra);
      notify(res.message || 'Bulk action completed.', action === 'delete' ? 'warning' : 'success');
      if (action === 'delete') {
        setSelectedIds([]);
      }
      await fetchData({ silent: true });
    } catch (err) {
      notify('Bulk operation failed: ' + (err.response?.data?.message || err.message), 'danger');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleQuickAddCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) {
      setCatError('Please enter category name.');
      return;
    }

    try {
      setCatSubmitting(true);
      setCatError('');
      const res = await createCategory({
        name: newCatName.trim(),
        description: newCatDesc.trim(),
      });

      const updatedCats = await getCategories();
      setCategories(updatedCats);

      if (res.category?.id) {
        const setter = catTargetModal === 'edit' ? setEditForm : setUploadForm;
        setter((prev) => ({
          ...prev,
          categoryIds: [...prev.categoryIds, res.category.id],
        }));
      }

      setNewCatName('');
      setNewCatDesc('');
      setShowAddCatModal(false);
    } catch (err) {
      setCatError(err.response?.data?.message || err.message || 'Failed to create category.');
    } finally {
      setCatSubmitting(false);
    }
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    setUploadError('');
    setUploadSuccess('');

    if (!uploadForm.title.trim()) {
      setUploadError('Game title is required.');
      return;
    }
    if (uploadForm.source_type !== 'embed' && !zipFile) {
      setUploadError('Please select a game ZIP file containing index.html.');
      return;
    }

    try {
      setUploadLoading(true);
      const formData = new FormData();
      appendMetadataToFormData(formData, uploadForm);
      if (thumbnailFile) formData.append('thumbnail', thumbnailFile);
      if (zipFile && uploadForm.source_type !== 'embed') {
        formData.append('gameZip', zipFile);
      }

      const res = await uploadGame(formData);
      setUploadSuccess(res.message || 'Game added successfully!');
      setUploadForm(EMPTY_FORM);
      setThumbnailFile(null);
      setZipFile(null);

      await fetchData({ silent: true });

      setTimeout(() => {
        setShowUploadModal(false);
        setUploadSuccess('');
      }, 900);
    } catch (err) {
      setUploadError(err.response?.data?.message || err.message || 'Upload failed.');
    } finally {
      setUploadLoading(false);
    }
  };

  const openEditModal = (game) => {
    const parsedCatIds = game.category_ids
      ? game.category_ids.split(',').map((id) => Number(id.trim())).filter(Boolean)
      : [];

    setEditForm({
      title: game.title || '',
      categoryIds: parsedCatIds,
      description: game.description || '',
      developer: game.developer || '',
      release_date: game.release_date || '',
      game_engine: game.game_engine || 'HTML5 / Canvas',
      platforms: game.platforms || 'Browser (Desktop, Mobile, Tablet)',
      orientation: game.orientation || 'Landscape',
      tags: game.tags || '',
      controls: parseControls(game.controls),
      source_type: game.source_type || 'zip',
      source_provider: game.source_provider || '',
      source_url: game.source_url || '',
      game_path: game.game_path || '',
      plays_count: game.plays_count || 0,
      likes_count: game.likes_count || 0,
      is_featured: Boolean(game.is_featured),
    });
    setEditThumbFile(null);
    setEditError('');
    setEditSuccess('');
    setEditingGame(game);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingGame) return;
    setEditError('');
    setEditSuccess('');

    if (!editForm.title.trim()) {
      setEditError('Game title is required.');
      return;
    }

    try {
      setEditLoading(true);
      const formData = new FormData();
      appendMetadataToFormData(formData, editForm);
      if (editThumbFile) formData.append('thumbnail', editThumbFile);

      await updateGame(editingGame.id, formData);
      setEditSuccess('Game details updated!');
      await fetchData({ silent: true });

      setTimeout(() => {
        setEditingGame(null);
        setEditSuccess('');
      }, 750);
    } catch (err) {
      setEditError(err.response?.data?.message || err.message || 'Update failed.');
    } finally {
      setEditLoading(false);
    }
  };

  const handleStatusChange = async (gameId, newStatus) => {
    setStatusBusyIds((prev) => ({ ...prev, [gameId]: true }));
    try {
      await updateGameStatus(gameId, newStatus);
      setGames((prev) => {
        const updated = prev.map((g) => (g.id === gameId ? { ...g, status: newStatus } : g));
        return filterStatus === 'all' || filterStatus === newStatus
          ? updated
          : updated.filter((g) => g.id !== gameId);
      });
      if (testingGame?.id === gameId) {
        setTestingGame((prev) => (prev ? { ...prev, status: newStatus } : null));
      }
      notify(`Game status updated to "${newStatus}".`);
      fetchData({ silent: true });
    } catch (err) {
      notify('Failed to update status: ' + (err.response?.data?.message || err.message), 'danger');
    } finally {
      setStatusBusyIds((prev) => {
        const next = { ...prev };
        delete next[gameId];
        return next;
      });
    }
  };

  const handleDelete = async (gameId, gameTitle) => {
    if (!window.confirm(`Are you sure you want to delete "${gameTitle}"?`)) return;
    setDeleteBusyIds((prev) => ({ ...prev, [gameId]: true }));
    try {
      await deleteGame(gameId);
      setGames((prev) => prev.filter((g) => g.id !== gameId));
      if (testingGame?.id === gameId) setTestingGame(null);
      notify(`"${gameTitle}" deleted permanently.`, 'warning');
      fetchData({ silent: true });
    } catch (err) {
      notify('Failed to delete game: ' + (err.response?.data?.message || err.message), 'danger');
    } finally {
      setDeleteBusyIds((prev) => {
        const next = { ...prev };
        delete next[gameId];
        return next;
      });
    }
  };

  return (
    <div>
      {/* Top Header */}
      <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
        <div>
          <h3 className="fw-bold mb-1">Games Catalog</h3>
          <p className="text-muted mb-0">Upload packages, assign categories, test gameplay, and publish.</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <Button
            variant="outline-warning"
            disabled={adsenseCleanupBusy}
            onClick={handleAdsenseCleanup}
            className="fw-semibold d-inline-flex align-items-center gap-1 text-dark"
            title="Fix Bus Games mismatch, rewrite copied descriptions, remove trademark-risk categories/titles"
          >
            {adsenseCleanupBusy ? <Spinner size="sm" animation="border" /> : <BsShieldCheck />}
            {adsenseCleanupBusy ? 'Cleaning Catalog...' : 'AdSense Policy Cleanup'}
          </Button>
          <Button
            variant="outline-success"
            disabled={seoUpgradingAll}
            onClick={handleBatchSeoUpgrade}
            className="fw-semibold d-inline-flex align-items-center gap-1"
            title="Expand existing games with short descriptions to 150-200 SEO words, tags & controls"
          >
            {seoUpgradingAll ? <Spinner size="sm" animation="border" /> : <BsMagic />}
            {seoUpgradingAll ? 'Upgrading SEO...' : 'Auto-SEO Thin Games (150–200w)'}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setUploadForm(EMPTY_FORM);
              setUploadError('');
              setUploadSuccess('');
              setShowUploadModal(true);
            }}
            className="fw-semibold"
          >
            <BsPlusLg className="me-1" /> Add New Game
          </Button>
        </div>
      </div>

      {toastMsg && (
        <Alert variant={toastMsg.variant} dismissible onClose={() => setToastMsg(null)} className="py-2">
          {toastMsg.text}
        </Alert>
      )}

      {/* Filter & View Bar */}
      <Card className="border-0 shadow-sm mb-3 p-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <ButtonGroup size="sm">
              {['all', 'testing', 'published', 'draft'].map((status) => (
                <Button
                  key={status}
                  variant={filterStatus === status ? 'primary' : 'outline-secondary'}
                  onClick={() => setFilterStatus(status)}
                  className="text-capitalize"
                >
                  {status}
                </Button>
              ))}
            </ButtonGroup>

            <Form.Select
              size="sm"
              style={{ width: '175px' }}
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name}</option>
              ))}
            </Form.Select>

            <Form.Select
              size="sm"
              style={{ width: '185px' }}
              value={filterSource}
              onChange={(e) => setFilterSource(e.target.value)}
            >
              <option value="all">All Sources</option>
              {availableSources.map((src) => (
                <option key={src.name} value={src.name}>
                  {src.name} ({src.count})
                </option>
              ))}
            </Form.Select>

            <Form.Select
              size="sm"
              style={{ width: '155px' }}
              value={filterSeo}
              onChange={(e) => setFilterSeo(e.target.value)}
            >
              <option value="all">All SEO</option>
              <option value="thin">Thin SEO (&lt;130w)</option>
              <option value="ready">SEO Ready (130w+)</option>
            </Form.Select>

            {filteredGames.length > 0 && (
              <Form.Check
                type="checkbox"
                id="select-all-filtered"
                className="small fw-semibold ms-1"
                label={`Select All (${filteredGames.length})`}
                checked={isAllFilteredSelected}
                onChange={toggleSelectAllFiltered}
              />
            )}
          </div>

          <div className="d-flex align-items-center gap-2">
            <InputGroup size="sm" style={{ width: '230px' }}>
              <InputGroup.Text className="bg-light">
                {refreshing ? <Spinner size="sm" animation="border" /> : <BsSearch />}
              </InputGroup.Text>
              <Form.Control
                placeholder="Search title, tag, studio..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </InputGroup>

            <ButtonGroup size="sm">
              <Button
                variant={viewMode === 'grid' ? 'dark' : 'outline-secondary'}
                onClick={() => setViewMode('grid')}
                title="Grid View"
              >
                <BsGrid3X3GapFill />
              </Button>
              <Button
                variant={viewMode === 'list' ? 'dark' : 'outline-secondary'}
                onClick={() => setViewMode('list')}
                title="List View"
              >
                <BsListUl />
              </Button>
            </ButtonGroup>
          </div>
        </div>
      </Card>

      {/* Sticky Bulk Action Bar when games are selected */}
      {selectedIds.length > 0 && (
        <Card className="border-primary shadow-sm mb-3 p-2 px-3 bg-primary bg-opacity-10">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div className="d-flex align-items-center gap-2">
              <Badge bg="primary" className="px-2 py-1">{selectedIds.length} selected</Badge>
              <Button size="sm" variant="link" className="p-0 text-decoration-none small" onClick={() => setSelectedIds([])}>
                Clear
              </Button>
            </div>

            <div className="d-flex flex-wrap align-items-center gap-2">
              <Button
                size="sm"
                variant="dark"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('complete_improve')}
                title="Auto-assign best categories, 150–210w SEO, starter likes (if 0), heal & verify"
              >
                <BsStars className="me-1 text-warning" /> Complete &amp; Improve
              </Button>
              <Button
                size="sm"
                variant="success"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('publish')}
              >
                <BsCheckCircle className="me-1" /> Approve &amp; Publish
              </Button>
              <Button
                size="sm"
                variant="warning"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('testing')}
              >
                Move to Testing
              </Button>
              <Button
                size="sm"
                variant="outline-primary"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('auto_categorize')}
                title="Match and attach best categories for selected games"
              >
                <BsTagsFill className="me-1" /> Best Categories
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('seo_upgrade')}
              >
                <BsMagic className="me-1" /> SEO Upgrade (150–200w)
              </Button>
              <Button
                size="sm"
                variant="info"
                text="dark"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('heal_verify')}
              >
                <BsWrenchAdjustableCircleFill className="me-1" /> Heal &amp; Verify
              </Button>

              <InputGroup size="sm" style={{ width: '165px' }}>
                <InputGroup.Text className="bg-white text-danger">
                  <BsHeartFill size={11} />
                </InputGroup.Text>
                <Form.Control
                  type="number"
                  min={1}
                  max={5000}
                  value={bulkLikesAmount}
                  onChange={(e) => setBulkLikesAmount(e.target.value)}
                  disabled={bulkBusy}
                  aria-label="Likes to add"
                />
                <Button
                  variant="outline-danger"
                  disabled={bulkBusy}
                  onClick={() => handleBulkAction('add_likes', { likes_count: Number(bulkLikesAmount) || 25 })}
                >
                  + Likes
                </Button>
              </InputGroup>

              <InputGroup size="sm" style={{ width: '210px' }}>
                <Form.Select
                  value={bulkCategoryId}
                  onChange={(e) => setBulkCategoryId(e.target.value)}
                  disabled={bulkBusy}
                >
                  <option value="">+ Add Category...</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </Form.Select>
                <Button
                  variant="outline-dark"
                  disabled={bulkBusy || !bulkCategoryId}
                  onClick={() => handleBulkAction('add_category', { category_id: bulkCategoryId })}
                >
                  Apply
                </Button>
              </InputGroup>

              <Button
                size="sm"
                variant="danger"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('delete')}
              >
                <BsTrash className="me-1" /> Delete
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Main Content Area: Grid or List */}
      {loading ? (
        <div className="bg-white rounded-3 shadow-sm text-center py-5">
          <Spinner animation="border" variant="primary" />
          <p className="text-muted mt-2 mb-0">Loading games...</p>
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="bg-white rounded-3 shadow-sm text-center py-5 text-muted">
          <BsController size={48} className="mb-2 text-secondary opacity-50" />
          <h6>No matching games found.</h6>
          <p className="small mb-3">Upload a game package or clear your filters.</p>
          <Button variant="primary" size="sm" onClick={() => setShowUploadModal(true)}>
            Add New Game
          </Button>
        </div>
      ) : viewMode === 'grid' ? (
        <Row className="g-3">
          {filteredGames.map((game) => {
            const catList = game.category_names ? game.category_names.split(', ') : [];
            const isSelected = selectedIds.includes(game.id);
            return (
              <Col key={game.id} xs={12} sm={6} lg={4} xl={3}>
                <Card className={`h-100 shadow-sm admin-game-card overflow-hidden ${isSelected ? 'border border-2 border-primary' : 'border-0'}`}>
                  <div className="position-relative bg-dark" style={{ aspectRatio: '16 / 9' }}>
                    {game.thumbnail ? (
                      <img
                        src={getBackendUrl(game.thumbnail)}
                        alt={game.title}
                        className="w-100 h-100 object-fit-cover"
                      />
                    ) : (
                      <div className="w-100 h-100 d-flex align-items-center justify-content-center text-secondary">
                        <BsController size={40} />
                      </div>
                    )}
                    <div className="position-absolute top-0 start-0 p-2 d-flex flex-wrap align-items-center gap-1">
                      <Form.Check
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectId(game.id)}
                        title="Select game for bulk actions"
                        className="bg-white rounded px-1 m-0 shadow-sm"
                        style={{ paddingTop: '1px', paddingBottom: '1px' }}
                      />
                      {statusBadge(game.status)}
                      {renderVerifyBadge(game, openDiagnostics)}
                      {renderHealthBadge(game, openDiagnostics)}
                      {Boolean(game.is_featured) && (
                        <Badge bg="dark" className="text-warning"><BsStarFill size={10} /></Badge>
                      )}
                    </div>
                    <Badge bg="dark" className="position-absolute top-0 end-0 m-2 opacity-75">
                      {game.source_provider || game.source_type || 'zip'} · {formatSizeKb(game.size_kb, game.source_type)}
                    </Badge>
                  </div>

                  <Card.Body className="d-flex flex-column p-3">
                    <h6 className="fw-bold mb-1 text-truncate" title={game.title}>{game.title}</h6>
                    <small className="text-muted mb-1 d-block text-truncate">
                      {game.developer || 'No developer set'} · {game.plays_count || 0} plays · {game.likes_count || 0} likes
                    </small>
                    <small className="text-secondary mb-2 d-flex align-items-center justify-content-between gap-2" style={{ fontSize: '11px' }}>
                      <span className="text-truncate">
                        Origin: <strong>{game.source_provider || game.source_type || 'Direct ZIP'}</strong>
                      </span>
                      {game.source_url && /^https?:\/\//i.test(game.source_url) && (
                        <a
                          href={game.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-decoration-none flex-shrink-0"
                          title={game.source_url}
                        >
                          Source URL ↗
                        </a>
                      )}
                    </small>

                    <div className="d-flex flex-wrap gap-1 mb-3">
                      {renderSeoBadge(game)}
                      {catList.length > 0 ? (
                        catList.slice(0, 3).map((cat, i) => (
                          <Badge key={i} bg="light" text="dark" className="border fw-normal">
                            {cat}
                          </Badge>
                        ))
                      ) : (
                        <Badge bg="light" text="muted" className="border fw-normal">Uncategorized</Badge>
                      )}
                    </div>

                    <div className="mt-auto d-flex justify-content-between align-items-center pt-2 border-top gap-1">
                      <Button
                        variant="outline-primary"
                        size="sm"
                        onClick={() => setTestingGame(game)}
                        title="Test Gameplay"
                      >
                        <BsPlayFill /> Test
                      </Button>

                      <div className="d-flex gap-1">
                        <Button
                          variant="outline-secondary"
                          size="sm"
                          onClick={() => openEditModal(game)}
                          title="Edit Details"
                        >
                          <BsPencilSquare />
                        </Button>
                        {game.status !== 'published' ? (
                          <Button
                            variant="success"
                            size="sm"
                            disabled={Boolean(statusBusyIds[game.id])}
                            onClick={() => handleStatusChange(game.id, 'published')}
                            title="Publish Live"
                          >
                            {statusBusyIds[game.id] ? (
                              <Spinner size="sm" animation="border" />
                            ) : (
                              <BsCheckCircle />
                            )}
                          </Button>
                        ) : (
                          <Button
                            variant="outline-warning"
                            size="sm"
                            disabled={Boolean(statusBusyIds[game.id])}
                            onClick={() => handleStatusChange(game.id, 'testing')}
                            title="Move to Testing"
                          >
                            {statusBusyIds[game.id] ? (
                              <Spinner size="sm" animation="border" />
                            ) : (
                              'Pause'
                            )}
                          </Button>
                        )}
                        <Button
                          variant="outline-danger"
                          size="sm"
                          disabled={Boolean(deleteBusyIds[game.id])}
                          onClick={() => handleDelete(game.id, game.title)}
                          title="Delete"
                        >
                          {deleteBusyIds[game.id] ? (
                            <Spinner size="sm" animation="border" />
                          ) : (
                            <BsTrash />
                          )}
                        </Button>
                      </div>
                    </div>
                  </Card.Body>
                </Card>
              </Col>
            );
          })}
        </Row>
      ) : (
        <div className="bg-white rounded-3 shadow-sm p-3">
          <div className="table-responsive">
            <Table hover align="middle" className="mb-0">
              <thead className="table-light small text-secondary">
                <tr>
                  <th style={{ width: '36px' }}>
                    <Form.Check
                      type="checkbox"
                      checked={isAllFilteredSelected}
                      onChange={toggleSelectAllFiltered}
                      title="Select all matching games"
                    />
                  </th>
                  <th>GAME</th>
                  <th>SOURCE</th>
                  <th>CATEGORIES</th>
                  <th>STATUS</th>
                  <th>ENGAGEMENT</th>
                  <th>TEST</th>
                  <th className="text-end">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredGames.map((game) => {
                  const catList = game.category_names ? game.category_names.split(', ') : [];
                  const isSelected = selectedIds.includes(game.id);
                  return (
                    <tr key={game.id} className={isSelected ? 'table-primary bg-opacity-25' : ''}>
                      <td>
                        <Form.Check
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectId(game.id)}
                          aria-label={`Select ${game.title}`}
                        />
                      </td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          {game.thumbnail ? (
                            <img
                              src={getBackendUrl(game.thumbnail)}
                              alt={game.title}
                              style={{ width: '48px', height: '36px', objectFit: 'cover', borderRadius: '6px' }}
                            />
                          ) : (
                            <div className="p-2 bg-light rounded text-primary">
                              <BsController size={18} />
                            </div>
                          )}
                          <div>
                            <div className="fw-semibold d-flex align-items-center gap-1">
                              {game.title}
                              {Boolean(game.is_featured) && (
                                <BsStarFill className="text-warning" size={12} title="Featured" />
                              )}
                            </div>
                            <small className="text-muted">
                              {game.slug}
                              {game.developer ? ` · ${game.developer}` : ''}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="d-flex flex-column align-items-start gap-1">
                          <Badge bg="light" text="dark" className="border">
                            {game.source_provider || game.source_type || 'zip'}
                          </Badge>
                          <small className="text-muted" style={{ fontSize: '11px' }}>
                            {formatSizeKb(game.size_kb, game.source_type)}
                            {game.source_url && /^https?:\/\//i.test(game.source_url) && (
                              <>
                                {' · '}
                                <a href={game.source_url} target="_blank" rel="noreferrer" className="text-decoration-none">
                                  URL ↗
                                </a>
                              </>
                            )}
                          </small>
                        </div>
                      </td>
                      <td>
                        <div className="d-flex flex-wrap gap-1">
                          {catList.length > 0 ? (
                            catList.map((cat, idx) => (
                              <Badge key={idx} bg="light" text="dark" className="border">
                                {cat}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-muted small">None</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="d-flex flex-column align-items-start gap-1">
                          {statusBadge(game.status)}
                          {renderVerifyBadge(game, openDiagnostics)}
                          {renderHealthBadge(game, openDiagnostics)}
                        </div>
                      </td>
                      <td>
                        <div className="d-flex flex-column align-items-start gap-1">
                          <small className="text-muted">
                            {game.plays_count || 0} plays · {game.likes_count || 0} likes
                          </small>
                          {renderSeoBadge(game)}
                        </div>
                      </td>
                      <td>
                        <Button
                          variant="outline-primary"
                          size="sm"
                          onClick={() => setTestingGame(game)}
                          className="d-inline-flex align-items-center gap-1"
                        >
                          <BsController /> Play / Test
                        </Button>
                      </td>
                      <td className="text-end text-nowrap">
                        <Button
                          variant="outline-secondary"
                          size="sm"
                          className="me-2"
                          onClick={() => openEditModal(game)}
                          title="Edit Details & Controls"
                        >
                          <BsPencilSquare />
                        </Button>
                        {game.status !== 'published' ? (
                          <Button
                            variant="success"
                            size="sm"
                            className="me-2 d-inline-flex align-items-center gap-1"
                            disabled={Boolean(statusBusyIds[game.id])}
                            onClick={() => handleStatusChange(game.id, 'published')}
                          >
                            {statusBusyIds[game.id] ? (
                              <><Spinner size="sm" animation="border" /> Publishing...</>
                            ) : (
                              <><BsCheckCircle /> Publish</>
                            )}
                          </Button>
                        ) : (
                          <Button
                            variant="outline-warning"
                            size="sm"
                            className="me-2 d-inline-flex align-items-center gap-1"
                            disabled={Boolean(statusBusyIds[game.id])}
                            onClick={() => handleStatusChange(game.id, 'testing')}
                          >
                            {statusBusyIds[game.id] ? (
                              <><Spinner size="sm" animation="border" /> Pausing...</>
                            ) : (
                              'Unpublish'
                            )}
                          </Button>
                        )}
                        <Button
                          variant="outline-danger"
                          size="sm"
                          disabled={Boolean(deleteBusyIds[game.id])}
                          onClick={() => handleDelete(game.id, game.title)}
                        >
                          {deleteBusyIds[game.id] ? (
                            <Spinner size="sm" animation="border" />
                          ) : (
                            <BsTrash />
                          )}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        </div>
      )}

      {/* UPLOAD GAME MODAL */}
      <Modal show={showUploadModal} onHide={() => !uploadLoading && setShowUploadModal(false)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title className="h5 fw-bold">Add New Game</Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleUploadSubmit}>
          <Modal.Body className="p-4">
            {uploadError && <Alert variant="danger">{uploadError}</Alert>}
            {uploadSuccess && <Alert variant="success">{uploadSuccess}</Alert>}

            <GameFormFields
              form={uploadForm}
              setForm={setUploadForm}
              categories={categories}
              onOpenAddCategory={() => {
                setCatTargetModal('upload');
                setShowAddCatModal(true);
              }}
              isEdit={false}
              onZipChange={setZipFile}
              onThumbnailChange={setThumbnailFile}
            />
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowUploadModal(false)} disabled={uploadLoading}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={uploadLoading}>
              {uploadLoading ? (
                <>
                  <Spinner size="sm" animation="border" className="me-2" />
                  Processing...
                </>
              ) : (
                'Save & Verify Game'
              )}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* EDIT GAME DETAILS MODAL */}
      <Modal show={!!editingGame} onHide={() => !editLoading && setEditingGame(null)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title className="h5 fw-bold">Edit Game: {editingGame?.title}</Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleEditSubmit}>
          <Modal.Body className="p-4">
            {editError && <Alert variant="danger">{editError}</Alert>}
            {editSuccess && <Alert variant="success">{editSuccess}</Alert>}

            <GameFormFields
              form={editForm}
              setForm={setEditForm}
              categories={categories}
              onOpenAddCategory={() => {
                setCatTargetModal('edit');
                setShowAddCatModal(true);
              }}
              isEdit={true}
              onThumbnailChange={setEditThumbFile}
              existingThumbnailUrl={editingGame?.thumbnail ? getBackendUrl(editingGame.thumbnail) : ''}
            />
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setEditingGame(null)} disabled={editLoading}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={editLoading}>
              {editLoading ? (
                <>
                  <Spinner size="sm" animation="border" className="me-2" />
                  Saving Changes...
                </>
              ) : (
                'Save Changes'
              )}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* MINI ADD CATEGORY MODAL */}
      <Modal show={showAddCatModal} onHide={() => !catSubmitting && setShowAddCatModal(false)} centered size="sm">
        <Modal.Header closeButton>
          <Modal.Title className="h6 fw-bold">Add New Category</Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleQuickAddCategory}>
          <Modal.Body>
            {catError && <Alert variant="danger" className="py-1 small">{catError}</Alert>}
            <Form.Group className="mb-3">
              <Form.Label className="small fw-semibold">Category Name *</Form.Label>
              <Form.Control
                type="text"
                placeholder="Enter category name"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                autoFocus
                required
              />
            </Form.Group>
            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Description</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                placeholder="Enter category description"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="p-2">
            <Button variant="secondary" size="sm" onClick={() => setShowAddCatModal(false)} disabled={catSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={catSubmitting}>
              {catSubmitting ? 'Adding...' : 'Add & Select'}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* GAME TEST / PLAY MODAL */}
      <Modal
        show={!!testingGame}
        onHide={() => setTestingGame(null)}
        size="xl"
        centered
        dialogClassName="modal-90w"
      >
        <Modal.Header closeButton>
          <Modal.Title className="h5 fw-bold d-flex align-items-center gap-2">
            <BsController /> Testing: {testingGame?.title}
            {statusBadge(testingGame?.status)}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-0 bg-black text-center" style={{ minHeight: '520px' }}>
          {testingGame && (
            <iframe
              src={getBackendUrl(testingGame.game_path)}
              title={testingGame.title}
              style={{ width: '100%', height: '540px', border: 'none' }}
              allow="autoplay; fullscreen; keyboard"
            />
          )}
        </Modal.Body>
        <Modal.Footer className="d-flex justify-content-between">
          <div className="d-flex align-items-center gap-2">
            <span className="small text-muted">
              Path: <code>{testingGame?.game_path}</code>
            </span>
            <Button
              variant="outline-secondary"
              size="sm"
              href={getBackendUrl(testingGame?.game_path)}
              target="_blank"
              rel="noreferrer"
            >
              Open in New Tab ↗
            </Button>
          </div>
          <div className="d-flex gap-2">
            {testingGame && (
              <Button
                variant="outline-primary"
                size="sm"
                disabled={healingGameId === testingGame.id}
                onClick={() => handleHealGame(testingGame)}
              >
                <BsWrenchAdjustableCircleFill className="me-1" />
                {healingGameId === testingGame.id ? 'Healing...' : 'Scan & Auto-Heal'}
              </Button>
            )}
            {testingGame?.status !== 'published' && (() => {
              const nextTestGame = filteredGames.find(
                (g) => g.status === 'testing' && g.id !== testingGame?.id
              );
              const isBusy = Boolean(statusBusyIds[testingGame?.id]);
              return (
                <>
                  <Button
                    variant="success"
                    size="sm"
                    disabled={isBusy}
                    onClick={async () => {
                      await handleStatusChange(testingGame.id, 'published');
                      setTestingGame(null);
                    }}
                  >
                    {isBusy ? (
                      <><Spinner size="sm" animation="border" className="me-1" /> Publishing...</>
                    ) : (
                      <><BsCheckCircle className="me-1" /> Approve &amp; Publish Live</>
                    )}
                  </Button>
                  {nextTestGame && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isBusy}
                      onClick={async () => {
                        await handleStatusChange(testingGame.id, 'published');
                        setTestingGame(nextTestGame);
                      }}
                    >
                      Approve &amp; Next Testing →
                    </Button>
                  )}
                </>
              );
            })()}
            <Button variant="secondary" size="sm" onClick={() => setTestingGame(null)}>
              Close
            </Button>
          </div>
        </Modal.Footer>
      </Modal>

      {/* GAME DIAGNOSTICS & AUTO-HEAL MODAL */}
      <Modal show={!!inspectGame} onHide={() => setInspectGame(null)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title className="h5 fw-bold d-flex align-items-center gap-2">
            Diagnostics: {inspectGame?.title}
            {inspectGame && renderHealthBadge(inspectGame, () => {})}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 p-2 px-3 bg-light rounded border">
            <div className="small text-muted text-break">
              Source: <strong>{inspectGame?.source_provider || inspectGame?.source_type || 'Direct ZIP Upload'}</strong>
              {inspectGame?.source_url && /^https?:\/\//i.test(inspectGame.source_url) && (
                <>
                  {' '}
                  (<a href={inspectGame.source_url} target="_blank" rel="noreferrer">Open Source URL ↗</a>)
                </>
              )}
              <br />
              Entry Path: <code>{inspectGame?.game_path}</code> · Storage: <strong>{formatSizeKb(inspectGame?.size_kb, inspectGame?.source_type)}</strong>
            </div>
            {inspectGame && (
              <div className="d-flex gap-2">
                <Button
                  size="sm"
                  variant="outline-success"
                  disabled={healingGameId === inspectGame.id}
                  onClick={async () => {
                    setHealingGameId(inspectGame.id);
                    try {
                      const res = await verifyGame(inspectGame.id);
                      notify(res.message, res.verification_status === 'failed' ? 'warning' : 'success');
                      await fetchData({ silent: true });
                      if (res.game) setInspectGame(res.game);
                      const iss = await getIssues({ gameId: inspectGame.id });
                      setInspectIssues(iss.issues || []);
                    } finally {
                      setHealingGameId(null);
                    }
                  }}
                >
                  Re-Verify
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={healingGameId === inspectGame.id}
                  onClick={() => handleHealGame(inspectGame)}
                  className="text-nowrap"
                >
                  <BsWrenchAdjustableCircleFill className="me-1" />
                  {healingGameId === inspectGame.id ? 'Scanning...' : 'Scan & Auto-Heal'}
                </Button>
              </div>
            )}
          </div>

          {/* Automated Pre-Test Verification Checklist */}
          {(() => {
            let checks = [];
            try { checks = JSON.parse(inspectGame?.verification_notes || '[]'); } catch {}
            if (!Array.isArray(checks) || checks.length === 0) return null;
            return (
              <Card className="p-3 mb-3 border bg-light">
                <div className="fw-bold small text-uppercase text-secondary mb-2">
                  Automated Pre-Test Verification Checklist
                </div>
                <div className="d-flex flex-column gap-1">
                  {checks.map((c, idx) => (
                    <div key={idx} className="small d-flex justify-content-between align-items-center">
                      <span>
                        <strong className={c.passed ? 'text-success' : 'text-danger'}>
                          {c.passed ? '✓' : '✗'} {c.name}
                        </strong>
                      </span>
                      <span className="text-muted text-end ms-2">{c.detail}</span>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })()}

          {inspectLoading ? (
            <div className="text-center py-4"><Spinner animation="border" size="sm" /></div>
          ) : inspectIssues.length === 0 ? (
            <Alert variant="success" className="mb-0">
              No errors or missing assets logged for this game. Click <strong>Scan &amp; Auto-Heal</strong> above to audit HTML &amp; local files anytime.
            </Alert>
          ) : (
            <div className="d-flex flex-column gap-2">
              {inspectIssues.map((iss) => (
                <Card key={iss.id} className="p-3 border">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <div className="d-flex gap-1 align-items-center">
                      <Badge bg={iss.status === 'auto_fixed' ? 'info' : iss.status === 'resolved' ? 'success' : 'danger'} text={iss.status === 'auto_fixed' ? 'dark' : undefined}>
                        {iss.status}
                      </Badge>
                      <Badge bg="light" text="dark" className="border">{iss.issue_type}</Badge>
                      <Badge bg="light" text="secondary" className="border">{iss.source}</Badge>
                      {iss.occurrences > 1 && <Badge bg="warning" text="dark">{iss.occurrences}x</Badge>}
                    </div>
                    {iss.status === 'open' && (
                      <Button size="sm" variant="outline-success" onClick={() => handleResolveIssue(iss.id)}>
                        Mark Resolved
                      </Button>
                    )}
                  </div>
                  <div className="fw-semibold small">{iss.message}</div>
                  {iss.asset_url && <div className="small text-muted">Asset: <code>{iss.asset_url}</code></div>}
                  <div className="small text-secondary mt-1 p-2 bg-light rounded">
                    <strong>Fix / Solution:</strong> {iss.solution}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" size="sm" onClick={() => setInspectGame(null)}>Close</Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default GamesPage;
