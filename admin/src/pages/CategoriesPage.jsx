import React, { useState, useEffect } from 'react';
import { Table, Button, Badge, Modal, Form, Alert, Spinner } from 'react-bootstrap';
import { BsPlusLg, BsTrash, BsTagsFill, BsGridFill } from 'react-icons/bs';
import { getCategories, createCategory, deleteCategory } from '../services/api';

const CategoriesPage = () => {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchCats = async () => {
    try {
      setLoading(true);
      const data = await getCategories();
      setCategories(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCats();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a category name.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      await createCategory({ name: name.trim(), description: description.trim() });
      setName('');
      setDescription('');
      setShowModal(false);
      await fetchCats();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to create category.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id, catName) => {
    if (window.confirm(`Are you sure you want to delete category "${catName}"?`)) {
      try {
        await deleteCategory(id);
        fetchCats();
      } catch (err) {
        alert('Failed to delete: ' + err.message);
      }
    }
  };

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h3 className="fw-bold mb-1">Categories</h3>
          <p className="text-muted mb-0">Manage game classifications and tags.</p>
        </div>
        <Button variant="primary" onClick={() => setShowModal(true)}>
          <BsPlusLg className="me-1" /> Add Category
        </Button>
      </div>

      <div className="bg-white rounded-3 shadow-sm p-3">
        {loading ? (
          <div className="text-center py-5">
            <Spinner animation="border" variant="primary" />
            <p className="text-muted mt-2 mb-0">Loading categories...</p>
          </div>
        ) : categories.length === 0 ? (
          <div className="text-center py-5 text-muted">
            <BsTagsFill size={40} className="mb-2 text-secondary opacity-50" />
            <h6>No categories found.</h6>
            <Button variant="primary" size="sm" onClick={() => setShowModal(true)} className="mt-2">
              Create First Category
            </Button>
          </div>
        ) : (
          <div className="table-responsive">
            <Table hover align="middle" className="mb-0">
              <thead className="table-light small text-secondary">
                <tr>
                  <th>CATEGORY NAME</th>
                  <th>SLUG</th>
                  <th>DESCRIPTION</th>
                  <th>GAMES LINKED</th>
                  <th className="text-end">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => (
                  <tr key={cat.id}>
                    <td className="fw-semibold">
                      <div className="d-flex align-items-center gap-2">
                        <div className="p-2 bg-light rounded text-primary">
                          <BsGridFill size={16} />
                        </div>
                        {cat.name}
                      </div>
                    </td>
                    <td><code>{cat.slug}</code></td>
                    <td className="text-muted small">{cat.description || '—'}</td>
                    <td>
                      <Badge bg="secondary" pill>
                        {cat.games_count || 0} games
                      </Badge>
                    </td>
                    <td className="text-end">
                      <Button
                        variant="outline-danger"
                        size="sm"
                        onClick={() => handleDelete(cat.id, cat.name)}
                        title="Delete category"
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
      </div>

      {/* ADD CATEGORY MODAL */}
      <Modal show={showModal} onHide={() => !submitting && setShowModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title className="h5 fw-bold">Add Category</Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleSubmit}>
          <Modal.Body>
            {error && <Alert variant="danger">{error}</Alert>}
            <Form.Group className="mb-3" controlId="catName">
              <Form.Label className="fw-semibold">Category Name *</Form.Label>
              <Form.Control
                type="text"
                placeholder="Enter category name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </Form.Group>

            <Form.Group className="mb-3" controlId="catDesc">
              <Form.Label className="fw-semibold">Description</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                placeholder="Enter category description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => setShowModal(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Category'}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>
    </div>
  );
};

export default CategoriesPage;
