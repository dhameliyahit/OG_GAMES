import React, { useState } from 'react';
import { Container, Card, Form, Button, Alert, Spinner } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    try {
      setSubmitting(true);
      const res = await login(email.trim(), password);
      if (res?.success) {
        navigate('/', { replace: true });
      } else {
        setError(res?.message || 'Invalid email or password.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container className="d-flex justify-content-center align-items-center min-vh-100 bg-light">
      <Card style={{ width: '400px', maxWidth: '94vw' }} className="p-4 shadow-sm border-0">
        <div className="text-center mb-4">
          <h4 className="fw-bold mb-1">OG Games Admin</h4>
          <p className="text-muted small mb-0">Sign in to manage games, sources &amp; settings</p>
        </div>

        {error && <Alert variant="danger" className="py-2 small">{error}</Alert>}

        <Form onSubmit={handleSubmit}>
          <Form.Group className="mb-3" controlId="email">
            <Form.Label className="small fw-semibold">Email</Form.Label>
            <Form.Control
              type="email"
              placeholder="admin@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </Form.Group>

          <Form.Group className="mb-3" controlId="password">
            <Form.Label className="small fw-semibold">Password</Form.Label>
            <Form.Control
              type="password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </Form.Group>

          <Button variant="primary" type="submit" className="w-100 mt-1" disabled={submitting}>
            {submitting ? (
              <><Spinner size="sm" animation="border" className="me-2" /> Signing in...</>
            ) : (
              'Sign In'
            )}
          </Button>
        </Form>

        <div className="mt-3 pt-3 border-top text-center text-muted" style={{ fontSize: '12px' }}>
          Default Admin: <code>admin@gmail.com</code> / <code>123456</code>
        </div>
      </Card>
    </Container>
  );
};

export default LoginPage;
