import React, { useState } from 'react';
import { Card, Row, Col, Badge, Button, Alert } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import {
  BsCloudDownloadFill,
  BsShieldCheck,
  BsFileEarmarkZipFill,
  BsLink45Deg,
  BsClipboard,
  BsCheck2,
  BsPlusLg,
} from 'react-icons/bs';

const HTTRACK_SCAN_RULE = '+*.png +*.jpg +*.jpeg +*.webp +*.svg +*.css +*.js +*.json +*.mp3 +*.ogg +*.wav +*.wasm +*.data';

const SourcesPage = () => {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const copyRule = () => {
    navigator.clipboard.writeText(HTTRACK_SCAN_RULE);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-2">
        <div>
          <h3 className="fw-bold mb-1">Game Sources &amp; Auto-Healer</h3>
          <p className="text-muted mb-0">
            Supported HTML5 package sources and automatic compatibility fixes applied during import.
          </p>
        </div>
        <Button variant="primary" onClick={() => navigate('/games')}>
          <BsPlusLg className="me-1" /> Add Game from Source
        </Button>
      </div>

      <Alert variant="info" className="d-flex align-items-center gap-2 border-0 shadow-sm">
        <BsShieldCheck size={22} />
        <div>
          <strong>Built-In Auto-Healer Engine Active:</strong> Every uploaded ZIP is automatically scanned to neutralize
          hotlink locks, inject silent audio 404 guards, and resolve nested entry points.
        </div>
      </Alert>

      <Row className="g-3 mt-1">
        {/* Source 1: Itch.io */}
        <Col md={6}>
          <Card className="border-0 shadow-sm h-100 p-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h5 className="fw-bold mb-0 d-flex align-items-center gap-2">
                <BsFileEarmarkZipFill className="text-danger" /> Itch.io HTML5 Packages
              </h5>
              <Badge bg="success">Auto-Healed</Badge>
            </div>
            <p className="text-muted small">
              HTML5 games exported from Itch.io include <code>htmlgame.js</code> domain checks that redirect players to an
              embed-hotlink error page outside itch.zone.
            </p>
            <ul className="small text-secondary mb-3">
              <li>Strips <code>htmlgame.js</code> script tags automatically</li>
              <li>Neutralizes <code>itch.io/embed-hotlink</code> location redirects</li>
              <li>Blocks unwanted popup tabs while keeping game canvas intact</li>
            </ul>
            <Button size="sm" variant="outline-primary" className="mt-auto align-self-start" onClick={() => navigate('/games')}>
              Import Itch.io ZIP
            </Button>
          </Card>
        </Col>

        {/* Source 2: WinHTTrack */}
        <Col md={6}>
          <Card className="border-0 shadow-sm h-100 p-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h5 className="fw-bold mb-0 d-flex align-items-center gap-2">
                <BsCloudDownloadFill className="text-primary" /> WinHTTrack Website Mirrors
              </h5>
              <Badge bg="success">Auto-Resolved</Badge>
            </div>
            <p className="text-muted small">
              HTTrack nests the playable file inside subfolders and puts a redirect wrapper at root. Our importer finds the
              real playable HTML automatically.
            </p>
            <div className="p-2 bg-light rounded border mb-2">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <span className="small fw-semibold">Recommended HTTrack Scan Rules:</span>
                <Button size="sm" variant="outline-secondary" className="py-0 px-2" onClick={copyRule}>
                  {copied ? <><BsCheck2 /> Copied</> : <><BsClipboard /> Copy</>}
                </Button>
              </div>
              <code className="small d-block text-break">{HTTRACK_SCAN_RULE}</code>
            </div>
            <Button size="sm" variant="outline-primary" className="mt-auto align-self-start" onClick={() => navigate('/games')}>
              Import HTTrack ZIP
            </Button>
          </Card>
        </Col>

        {/* Source 3: Unity / Godot / Construct / Phaser */}
        <Col md={6}>
          <Card className="border-0 shadow-sm h-100 p-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h5 className="fw-bold mb-0 d-flex align-items-center gap-2">
                <BsFileEarmarkZipFill className="text-warning" /> Custom Engines (Unity / Godot / Phaser)
              </h5>
              <Badge bg="primary">Native Static</Badge>
            </div>
            <p className="text-muted small">
              Upload your build folder zipped directly with <code>index.html</code> at the root or subfolder. Served statically
              by Fastify on port <code>7000</code> under <code>/games/&lt;slug&gt;/</code>.
            </p>
            <ul className="small text-secondary mb-3">
              <li>Supports WebGL, Three.js, Canvas, and WASM files</li>
              <li>Full-size 150MB multipart ZIP upload support</li>
              <li>Includes silent audio fallback guard for missing sound files</li>
            </ul>
            <Button size="sm" variant="outline-primary" className="mt-auto align-self-start" onClick={() => navigate('/games')}>
              Upload Game Build ZIP
            </Button>
          </Card>
        </Col>

        {/* Source 4: External Embed URL */}
        <Col md={6}>
          <Card className="border-0 shadow-sm h-100 p-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h5 className="fw-bold mb-0 d-flex align-items-center gap-2">
                <BsLink45Deg className="text-info" /> External Embed / CDN URL
              </h5>
              <Badge bg="info" text="dark">Zero Disk Usage</Badge>
            </div>
            <p className="text-muted small">
              Need to publish a game already hosted on your CDN or partner network? Select <strong>External Embed URL</strong> inside
              the Add Game modal and paste the HTTPS iframe URL directly.
            </p>
            <ul className="small text-secondary mb-3">
              <li>Instant publishing with zero ZIP extraction required</li>
              <li>Full support for categories, tags, controls guide, and real stats</li>
            </ul>
            <Button size="sm" variant="outline-primary" className="mt-auto align-self-start" onClick={() => navigate('/games')}>
              Add Embed Game
            </Button>
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default SourcesPage;
