import React, { useState } from 'react';
import { Form, Button, Row, Col, Badge } from 'react-bootstrap';
import { BsPlusLg, BsTagFill, BsTrash, BsShieldCheck, BsMagic } from 'react-icons/bs';
import { suggestCategories, suggestSeoContent } from '../services/api';

const CONTROL_PRESETS = {
  wasd: [
    { keys: 'W / A / S / D', action: 'Move' },
    { keys: 'Space', action: 'Jump / Action' },
  ],
  racing: [
    { keys: '↑ / ↓', action: 'Accelerate / Brake' },
    { keys: '← / →', action: 'Steer Left / Right' },
    { keys: 'Space', action: 'Handbrake / Boost' },
  ],
  mouse: [
    { keys: 'Left Click', action: 'Select / Shoot / Interact' },
    { keys: 'Mouse Move', action: 'Aim / Look' },
  ],
};

const SOURCE_OPTIONS = [
  { id: 'zip', label: 'HTML5 ZIP Package' },
  { id: 'itch', label: 'Itch.io ZIP' },
  { id: 'httrack', label: 'HTTrack Mirror ZIP' },
  { id: 'embed', label: 'External Embed URL' },
];

/**
 * Shared metadata, source selection, and controls builder for Upload & Edit modals
 */
const GameFormFields = ({
  form,
  setForm,
  categories,
  onOpenAddCategory,
  isEdit = false,
  onZipChange,
  onThumbnailChange,
  existingThumbnailUrl = '',
}) => {
  const [matchingCats, setMatchingCats] = useState(false);
  const [generatingSeo, setGeneratingSeo] = useState(false);

  const descWordCount = String(form.description || '').trim().split(/\s+/).filter(Boolean).length;

  const handleGenerateSeoContent = async () => {
    try {
      setGeneratingSeo(true);
      const res = await suggestSeoContent(form);
      if (res?.success) {
        setForm((prev) => ({
          ...prev,
          title: res.suggestedTitle || prev.title,
          description: res.suggestedDescription || prev.description,
          tags: res.suggestedTags || prev.tags,
          categoryIds:
            prev.categoryIds?.length > 0
              ? prev.categoryIds
              : (res.matchedCategoryIds || []),
          controls:
            prev.controls?.length > 0
              ? prev.controls
              : (res.suggestedControls || []),
        }));
      }
    } finally {
      setGeneratingSeo(false);
    }
  };

  const handleAutoMatchCategories = async () => {
    try {
      setMatchingCats(true);
      const res = await suggestCategories({
        title: form.title,
        description: form.description,
        tags: form.tags,
      });
      if (Array.isArray(res.matchedIds) && res.matchedIds.length > 0) {
        setForm((prev) => ({
          ...prev,
          categoryIds: [...new Set([...(prev.categoryIds || []), ...res.matchedIds])],
        }));
      }
    } finally {
      setMatchingCats(false);
    }
  };

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleCategory = (catId) => {
    setForm((prev) => ({
      ...prev,
      categoryIds: prev.categoryIds.includes(catId)
        ? prev.categoryIds.filter((id) => id !== catId)
        : [...prev.categoryIds, catId],
    }));
  };

  const addControlRow = () => {
    setForm((prev) => ({
      ...prev,
      controls: [...prev.controls, { keys: '', action: '' }],
    }));
  };

  const updateControlRow = (idx, field, value) => {
    setForm((prev) => ({
      ...prev,
      controls: prev.controls.map((item, i) => (i === idx ? { ...item, [field]: value } : item)),
    }));
  };

  const removeControlRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      controls: prev.controls.filter((_, i) => i !== idx),
    }));
  };

  const applyPreset = (presetKey) => {
    const preset = CONTROL_PRESETS[presetKey] || [];
    setForm((prev) => ({
      ...prev,
      controls: [...prev.controls, ...preset],
    }));
  };

  const isEmbedSource = form.source_type === 'embed';

  return (
    <>
      {/* SOURCE PROVIDER SELECTOR */}
      <Form.Group className="mb-3">
        <Form.Label className="fw-semibold d-flex align-items-center justify-content-between">
          <span>Game Source Type</span>
          {!isEmbedSource && (
            <Badge bg="info" text="dark" className="fw-normal d-inline-flex align-items-center gap-1">
              <BsShieldCheck /> Auto-Healer Active
            </Badge>
          )}
        </Form.Label>
        <div className="d-flex flex-wrap gap-2">
          {SOURCE_OPTIONS.map((opt) => (
            <Button
              key={opt.id}
              type="button"
              size="sm"
              variant={form.source_type === opt.id ? 'primary' : 'outline-secondary'}
              onClick={() => updateField('source_type', opt.id)}
            >
              {opt.label}
            </Button>
          ))}
        </div>
      </Form.Group>

      <Row className="g-3 mb-3">
        <Col md={8}>
          <Form.Group>
            <Form.Label className="fw-semibold">Game Title *</Form.Label>
            <Form.Control
              type="text"
              placeholder="e.g. Sunset Rush 3D"
              value={form.title}
              onChange={(e) => updateField('title', e.target.value)}
              required
            />
          </Form.Group>
        </Col>

        <Col md={4} className="d-flex align-items-end">
          <Form.Check
            type="switch"
            id={isEdit ? 'edit-featured-switch' : 'upload-featured-switch'}
            label="Featured Game"
            className="fw-semibold pb-2"
            checked={form.is_featured}
            onChange={(e) => updateField('is_featured', e.target.checked)}
          />
        </Col>
      </Row>

      {/* MULTI-CATEGORY SELECT */}
      <Form.Group className="mb-3">
        <div className="d-flex justify-content-between align-items-center mb-1">
          <Form.Label className="fw-semibold mb-0">Categories (Multi-select)</Form.Label>
          <div className="d-flex gap-1">
            <Button
              variant="outline-success"
              size="sm"
              className="py-0 px-2"
              style={{ fontSize: '12px' }}
              onClick={handleAutoMatchCategories}
              disabled={matchingCats || (!form.title && !form.tags && !form.description)}
              type="button"
              title="Automatically match existing categories from title, tags & description"
            >
              <BsMagic className="me-1" /> {matchingCats ? 'Matching...' : 'Auto-Match'}
            </Button>
            <Button
              variant="outline-primary"
              size="sm"
              className="py-0 px-2"
              style={{ fontSize: '12px' }}
              onClick={onOpenAddCategory}
              type="button"
            >
              <BsPlusLg className="me-1" /> Add Category
            </Button>
          </div>
        </div>

        <div className="p-2 border rounded-3 bg-light d-flex flex-wrap gap-2" style={{ maxHeight: '115px', overflowY: 'auto' }}>
          {categories.length === 0 ? (
            <span className="text-muted small">No categories yet. Click "Add Category" to create one.</span>
          ) : (
            categories.map((cat) => {
              const isSelected = form.categoryIds.includes(cat.id);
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
      </Form.Group>

      <Form.Group className="mb-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
          <Form.Label className="fw-semibold mb-0">
            About / Description
            <Badge
              bg={descWordCount >= 150 ? 'success' : descWordCount >= 60 ? 'warning' : 'secondary'}
              text={descWordCount >= 60 && descWordCount < 150 ? 'dark' : undefined}
              className="ms-2 fw-normal"
              style={{ fontSize: '11px' }}
            >
              {descWordCount} words {descWordCount >= 150 ? '✓ SEO Optimal (150+)' : '(Target 150–200w)'}
            </Badge>
          </Form.Label>
          <Button
            type="button"
            size="sm"
            variant="outline-primary"
            className="py-0 px-2"
            style={{ fontSize: '12px' }}
            disabled={generatingSeo || !form.title?.trim()}
            onClick={handleGenerateSeoContent}
            title="Auto-suggest clean title, 150–200 word ranking description, SEO tags, categories & starter controls"
          >
            <BsMagic className="me-1" />
            {generatingSeo ? 'Generating...' : 'Auto-Generate 150–200w SEO'}
          </Button>
        </div>
        <Form.Control
          as="textarea"
          rows={5}
          placeholder="Describe gameplay, objectives, controls tips, and features shown on the Game Detail page..."
          value={form.description}
          onChange={(e) => updateField('description', e.target.value)}
        />
      </Form.Group>

      {/* GAME DETAIL PAGE METADATA */}
      <div className="p-3 border rounded-3 bg-light mb-3">
        <div className="fw-semibold small text-uppercase text-secondary mb-2">
          Game Detail Page Information
        </div>
        <Row className="g-2">
          <Col md={6}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Developer / Studio</Form.Label>
              <Form.Control
                size="sm"
                type="text"
                placeholder="e.g. PixelCraft Studio"
                value={form.developer}
                onChange={(e) => updateField('developer', e.target.value)}
              />
            </Form.Group>
          </Col>
          <Col md={6}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Release Date</Form.Label>
              <Form.Control
                size="sm"
                type="text"
                placeholder="e.g. December 2026"
                value={form.release_date}
                onChange={(e) => updateField('release_date', e.target.value)}
              />
            </Form.Group>
          </Col>
          <Col md={4}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Game Engine</Form.Label>
              <Form.Select
                size="sm"
                value={form.game_engine}
                onChange={(e) => updateField('game_engine', e.target.value)}
              >
                <option value="HTML5 / Canvas">HTML5 / Canvas</option>
                <option value="WebGL / Three.js">WebGL / Three.js</option>
                <option value="Unity WebGL">Unity WebGL</option>
                <option value="Godot HTML5">Godot HTML5</option>
                <option value="Phaser">Phaser</option>
                <option value="Construct 3">Construct 3</option>
              </Form.Select>
            </Form.Group>
          </Col>
          <Col md={4}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Orientation</Form.Label>
              <Form.Select
                size="sm"
                value={form.orientation}
                onChange={(e) => updateField('orientation', e.target.value)}
              >
                <option value="Landscape">Landscape</option>
                <option value="Portrait">Portrait</option>
                <option value="Any / Responsive">Any / Responsive</option>
              </Form.Select>
            </Form.Group>
          </Col>
          <Col md={4}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Platforms</Form.Label>
              <Form.Control
                size="sm"
                type="text"
                placeholder="Browser (Desktop, Mobile)"
                value={form.platforms}
                onChange={(e) => updateField('platforms', e.target.value)}
              />
            </Form.Group>
          </Col>
          <Col md={8}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Tags (comma separated)</Form.Label>
              <Form.Control
                size="sm"
                type="text"
                placeholder="e.g. 3D, Highway, Endless, Single Player"
                value={form.tags}
                onChange={(e) => updateField('tags', e.target.value)}
              />
            </Form.Group>
          </Col>
          <Col md={2}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Plays</Form.Label>
              <Form.Control
                size="sm"
                type="number"
                min="0"
                value={form.plays_count}
                onChange={(e) => updateField('plays_count', e.target.value)}
              />
            </Form.Group>
          </Col>
          <Col md={2}>
            <Form.Group>
              <Form.Label className="small fw-semibold mb-1">Likes</Form.Label>
              <Form.Control
                size="sm"
                type="number"
                min="0"
                value={form.likes_count}
                onChange={(e) => updateField('likes_count', e.target.value)}
              />
            </Form.Group>
          </Col>
        </Row>
      </div>

      {/* CONTROLS GUIDE BUILDER */}
      <div className="p-3 border rounded-3 bg-light mb-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <span className="fw-semibold small text-uppercase text-secondary">
            Controls Guide (Shown on Game Detail Page)
          </span>
          <div className="d-flex flex-wrap gap-1">
            <Button size="sm" variant="outline-secondary" className="py-0 px-2" style={{ fontSize: '11px' }} type="button" onClick={() => applyPreset('racing')}>
              + Racing
            </Button>
            <Button size="sm" variant="outline-secondary" className="py-0 px-2" style={{ fontSize: '11px' }} type="button" onClick={() => applyPreset('wasd')}>
              + WASD
            </Button>
            <Button size="sm" variant="outline-secondary" className="py-0 px-2" style={{ fontSize: '11px' }} type="button" onClick={() => applyPreset('mouse')}>
              + Mouse
            </Button>
            <Button size="sm" variant="outline-primary" className="py-0 px-2" style={{ fontSize: '11px' }} type="button" onClick={addControlRow}>
              <BsPlusLg /> Add Key
            </Button>
          </div>
        </div>

        {form.controls.length === 0 ? (
          <div className="text-muted small">
            No controls added yet. Click "+ Add Key" or choose a preset above.
          </div>
        ) : (
          <div className="d-flex flex-column gap-2">
            {form.controls.map((ctrl, idx) => (
              <Row key={idx} className="g-2 align-items-center">
                <Col xs={4}>
                  <Form.Control
                    size="sm"
                    placeholder="Key (e.g. Space)"
                    value={ctrl.keys}
                    onChange={(e) => updateControlRow(idx, 'keys', e.target.value)}
                  />
                </Col>
                <Col xs={7}>
                  <Form.Control
                    size="sm"
                    placeholder="Action (e.g. Jump / Boost)"
                    value={ctrl.action}
                    onChange={(e) => updateControlRow(idx, 'action', e.target.value)}
                  />
                </Col>
                <Col xs={1} className="text-end">
                  <Button
                    size="sm"
                    variant="outline-danger"
                    type="button"
                    onClick={() => removeControlRow(idx)}
                    title="Remove control"
                  >
                    <BsTrash size={12} />
                  </Button>
                </Col>
              </Row>
            ))}
          </div>
        )}
      </div>

      {/* PACKAGE OR EMBED URL + THUMBNAIL */}
      <Row className="g-3">
        {isEmbedSource ? (
          <Col md={6}>
            <Form.Group>
              <Form.Label className="fw-semibold">External Embed / Game URL *</Form.Label>
              <Form.Control
                type="url"
                placeholder="https://example.com/game/index.html"
                value={form.source_url}
                onChange={(e) => updateField('source_url', e.target.value)}
                required
              />
              <Form.Text className="text-muted">
                Direct iframe-compatible HTML5 game URL.
              </Form.Text>
            </Form.Group>
          </Col>
        ) : (
          !isEdit && (
            <Col md={6}>
              <Form.Group>
                <Form.Label className="fw-semibold">Game Package (.ZIP) *</Form.Label>
                <Form.Control
                  type="file"
                  accept=".zip"
                  onChange={(e) => onZipChange(e.target.files[0])}
                  required
                />
                <Form.Text className="text-muted">
                  ZIP containing game files &amp; <code>index.html</code>. Auto-healed on upload.
                </Form.Text>
              </Form.Group>
            </Col>
          )
        )}

        <Col md={isEdit && !isEmbedSource ? 6 : 6}>
          <Form.Group>
            <Form.Label className="fw-semibold">
              {isEdit ? 'Replace Thumbnail Image (Optional)' : 'Thumbnail / Cover Image (Optional)'}
            </Form.Label>
            <div className="d-flex align-items-center gap-3">
              {existingThumbnailUrl && (
                <img
                  src={existingThumbnailUrl}
                  alt="Current thumbnail"
                  style={{ width: '64px', height: '48px', objectFit: 'cover', borderRadius: '6px', border: '1px solid #dee2e6' }}
                />
              )}
              <Form.Control
                type="file"
                accept="image/*"
                onChange={(e) => onThumbnailChange(e.target.files[0])}
              />
            </div>
          </Form.Group>
        </Col>
        {isEdit && !isEmbedSource && (
          <Col md={6}>
            <Form.Group>
              <Form.Label className="fw-semibold">Game Entry Path</Form.Label>
              <Form.Control
                type="text"
                value={form.game_path || ''}
                onChange={(e) => updateField('game_path', e.target.value)}
                placeholder="/games/<slug>/index.html"
              />
              <Form.Text className="text-muted">Relative path to the playable HTML file.</Form.Text>
            </Form.Group>
          </Col>
        )}
      </Row>
    </>
  );
};

export default GameFormFields;
