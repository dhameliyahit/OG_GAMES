import React, { useState, useEffect } from 'react';
import { 
  Table, 
  Button, 
  Badge, 
  Modal, 
  Form, 
  Alert, 
  Spinner, 
  ButtonGroup 
} from 'react-bootstrap';
import { 
  BsPlusLg, 
  BsController, 
  BsCheckCircle, 
  BsTrash, 
  BsTagFill 
} from 'react-icons/bs';
import { 
  getGames, 
  getCategories, 
  createCategory, 
  uploadGame, 
  updateGameStatus, 
  deleteGame 
} from '../services/api';

const GamesPage = () => {
  const [games, setGames] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all');

  // Upload Game Modal State
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');
  const [title, setTitle] = useState('');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
  const [description, setDescription] = useState('');
  const [thumbnailFile, setThumbnailFile] = useState(null);
  const [zipFile, setZipFile] = useState(null);

  // Mini "Add Category" Modal State (opened from within Add Game)
  const [showAddCatModal, setShowAddCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [catError, setCatError] = useState('');
  const [catSubmitting, setCatSubmitting] = useState(false);

  // Play/Test Modal State
  const [testingGame, setTestingGame] = useState(null);

  // Fetch games & categories
  const fetchData = async () => {
    try {
      setLoading(true);
      const [gamesData, catsData] = await Promise.all([
        getGames(filterStatus),
        getCategories()
      ]);
      setGames(gamesData);
      setCategories(catsData);
    } catch (err) {
      console.error('Failed to load data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [filterStatus]);

  // Toggle category in multi-select list
  const toggleCategory = (catId) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  // Create new category on the fly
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
        description: newCatDesc.trim()
      });

      // Refresh categories from API
      const updatedCats = await getCategories();
      setCategories(updatedCats);

      // Automatically select the newly created category!
      if (res.category?.id) {
        setSelectedCategoryIds((prev) => [...prev, res.category.id]);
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

  // Handle ZIP & Game Upload
  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    setUploadError('');
    setUploadSuccess('');

    if (!title.trim()) {
      setUploadError('Game title is required.');
      return;
    }
    if (!zipFile) {
      setUploadError('Please select a game ZIP file containing index.html.');
      return;
    }

    try {
      setUploadLoading(true);
      const formData = new FormData();
      formData.append('title', title);
      formData.append('category_ids', selectedCategoryIds.join(','));
      formData.append('description', description);
      if (thumbnailFile) formData.append('thumbnail', thumbnailFile);
      formData.append('gameZip', zipFile);

      const res = await uploadGame(formData);
      setUploadSuccess(res.message || 'Game uploaded successfully!');

      // Reset form
      setTitle('');
      setDescription('');
      setSelectedCategoryIds([]);
      setThumbnailFile(null);
      setZipFile(null);

      // Refresh games list
      await fetchData();

      setTimeout(() => {
        setShowUploadModal(false);
        setUploadSuccess('');
      }, 1200);
    } catch (err) {
      setUploadError(err.response?.data?.message || err.message || 'Upload failed.');
    } finally {
      setUploadLoading(false);
    }
  };

  // Change Status (e.g. testing -> published)
  const handleStatusChange = async (gameId, newStatus) => {
    try {
      await updateGameStatus(gameId, newStatus);
      fetchData();
    } catch (err) {
      alert('Failed to update status: ' + err.message);
    }
  };

  // Delete Game
  const handleDelete = async (gameId, gameTitle) => {
    if (window.confirm(`Are you sure you want to delete "${gameTitle}"?`)) {
      try {
        await deleteGame(gameId);
        fetchData();
      } catch (err) {
        alert('Failed to delete game: ' + err.message);
      }
    }
  };

  return (
    <div>
      {/* Top Header */}
      <div className="d-flex flex-wrap justify-content-between align-items-center mb-4">
        <div>
          <h3 className="fw-bold mb-1">Games Management</h3>
          <p className="text-muted mb-0">Upload ZIP packages, attach multiple categories, test, and publish.</p>
        </div>
        <Button variant="primary" onClick={() => setShowUploadModal(true)} className="fw-semibold">
          <BsPlusLg className="me-1" /> Upload Game (ZIP)
        </Button>
      </div>

      {/* Filter Tabs */}
      <div className="mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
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
        <span className="text-muted small">Total: {games.length} games</span>
      </div>

      {/* Games Table */}
      <div className="bg-white rounded-3 shadow-sm p-3">
        {loading ? (
          <div className="text-center py-5">
            <Spinner animation="border" variant="primary" />
            <p className="text-muted mt-2 mb-0">Loading games...</p>
          </div>
        ) : games.length === 0 ? (
          <div className="text-center py-5 text-muted">
            <BsController size={48} className="mb-2 text-secondary opacity-50" />
            <h6>No games found in this category.</h6>
            <p className="small mb-3">Click below to upload your first game package.</p>
            <Button variant="primary" size="sm" onClick={() => setShowUploadModal(true)}>
              Upload Game (ZIP)
            </Button>
          </div>
        ) : (
          <div className="table-responsive">
            <Table hover align="middle" className="mb-0">
              <thead className="table-light small text-secondary">
                <tr>
                  <th>GAME</th>
                  <th>CATEGORIES</th>
                  <th>STATUS</th>
                  <th>PLAYS</th>
                  <th>TEST & PREVIEW</th>
                  <th className="text-end">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {games.map((game) => {
                  const catList = game.category_names ? game.category_names.split(', ') : [];
                  return (
                    <tr key={game.id}>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <div className="p-2 bg-light rounded text-primary">
                            <BsController size={18} />
                          </div>
                          <div>
                            <div className="fw-semibold">{game.title}</div>
                            <small className="text-muted">{game.slug}</small>
                          </div>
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
                        {game.status === 'published' && <Badge bg="success">Live / Published</Badge>}
                        {game.status === 'testing' && <Badge bg="warning" text="dark">Testing Required</Badge>}
                        {game.status === 'draft' && <Badge bg="secondary">Draft</Badge>}
                        {game.status === 'archived' && <Badge bg="dark">Archived</Badge>}
                      </td>
                      <td>{game.plays_count || 0}</td>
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
                      <td className="text-end">
                        {game.status !== 'published' ? (
                          <Button
                            variant="success"
                            size="sm"
                            className="me-2 d-inline-flex align-items-center gap-1"
                            onClick={() => handleStatusChange(game.id, 'published')}
                            title="Publish to Live Website"
                          >
                            <BsCheckCircle /> Publish
                          </Button>
                        ) : (
                          <Button
                            variant="outline-warning"
                            size="sm"
                            className="me-2"
                            onClick={() => handleStatusChange(game.id, 'testing')}
                            title="Revert to testing mode"
                          >
                            Unpublish
                          </Button>
                        )}
                        <Button
                          variant="outline-danger"
                          size="sm"
                          onClick={() => handleDelete(game.id, game.title)}
                          title="Delete Game"
                        >
                          <BsTrash />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
      </div>

      {/* UPLOAD GAME MODAL */}
      <Modal show={showUploadModal} onHide={() => !uploadLoading && setShowUploadModal(false)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title className="h5 fw-bold">Upload New Game (.ZIP)</Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleUploadSubmit}>
          <Modal.Body className="p-4">
            {uploadError && <Alert variant="danger">{uploadError}</Alert>}
            {uploadSuccess && <Alert variant="success">{uploadSuccess}</Alert>}

            <Form.Group className="mb-3" controlId="gameTitle">
              <Form.Label className="fw-semibold">Game Title *</Form.Label>
              <Form.Control
                type="text"
                placeholder="Enter game name"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </Form.Group>

            {/* MULTI-CATEGORY SELECT SECTION */}
            <Form.Group className="mb-3">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <Form.Label className="fw-semibold mb-0">Categories (Select one or multiple)</Form.Label>
                <Button
                  variant="outline-primary"
                  size="sm"
                  className="py-0 px-2"
                  style={{ fontSize: '12px' }}
                  onClick={() => setShowAddCatModal(true)}
                  type="button"
                >
                  <BsPlusLg className="me-1" /> Add Category
                </Button>
              </div>

              <div className="p-2 border rounded-3 bg-light d-flex flex-wrap gap-2" style={{ maxHeight: '130px', overflowY: 'auto' }}>
                {categories.length === 0 ? (
                  <span className="text-muted small">No categories yet. Click "Add Category" to create one.</span>
                ) : (
                  categories.map((cat) => {
                    const isSelected = selectedCategoryIds.includes(cat.id);
                    return (
                      <Button
                        key={cat.id}
                        type="button"
                        size="sm"
                        variant={isSelected ? 'primary' : 'outline-secondary'}
                        className="rounded-pill d-inline-flex align-items-center gap-1"
                        onClick={() => toggleCategory(cat.id)}
                      >
                        <BsTagFill size={11} /> {cat.name} {isSelected && '✓'}
                      </Button>
                    );
                  })
                )}
              </div>
              <Form.Text className="text-muted">
                Selected: {selectedCategoryIds.length} {selectedCategoryIds.length === 1 ? 'category' : 'categories'}
              </Form.Text>
            </Form.Group>

            <Form.Group className="mb-3" controlId="gameDescription">
              <Form.Label className="fw-semibold">Description</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                placeholder="Enter game description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Form.Group>

            <Form.Group className="mb-3" controlId="gameZip">
              <Form.Label className="fw-semibold">Game Package (.ZIP) *</Form.Label>
              <Form.Control
                type="file"
                accept=".zip"
                onChange={(e) => setZipFile(e.target.files[0])}
                required
              />
              <Form.Text className="text-muted">
                ZIP must contain the game files and an <code>index.html</code> entry point.
              </Form.Text>
            </Form.Group>

            <Form.Group className="mb-3" controlId="gameThumbnail">
              <Form.Label className="fw-semibold">Thumbnail / Cover Image (Optional)</Form.Label>
              <Form.Control
                type="file"
                accept="image/*"
                onChange={(e) => setThumbnailFile(e.target.files[0])}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowUploadModal(false)} disabled={uploadLoading}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={uploadLoading}>
              {uploadLoading ? (
                <>
                  <Spinner size="sm" animation="border" className="me-2" />
                  Extracting & Verifying...
                </>
              ) : (
                'Upload & Verify Game'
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
            <Badge bg={testingGame?.status === 'published' ? 'success' : 'warning'}>
              {testingGame?.status}
            </Badge>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-0 bg-black text-center" style={{ minHeight: '520px' }}>
          {testingGame && (
            <iframe
              src={`http://localhost:7000${testingGame.game_path}`}
              title={testingGame.title}
              style={{ width: '100%', height: '540px', border: 'none' }}
              allow="autoplay; fullscreen; keyboard"
            />
          )}
        </Modal.Body>
        <Modal.Footer className="d-flex justify-content-between">
          <div className="d-flex align-items-center gap-2">
            <span className="small text-muted">
              URL: <code>{testingGame?.game_path}</code>
            </span>
            <Button
              variant="outline-secondary"
              size="sm"
              href={`http://localhost:7000${testingGame?.game_path}`}
              target="_blank"
              rel="noreferrer"
            >
              Open in New Tab ↗
            </Button>
          </div>
          <div className="d-flex gap-2">
            {testingGame?.status !== 'published' && (
              <Button 
                variant="success" 
                size="sm"
                onClick={() => {
                  handleStatusChange(testingGame.id, 'published');
                  setTestingGame(null);
                }}
              >
                <BsCheckCircle className="me-1" /> Mark Approved & Publish Live
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setTestingGame(null)}>
              Close Test
            </Button>
          </div>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default GamesPage;
