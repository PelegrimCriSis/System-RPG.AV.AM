import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';
import './login.css';

export default function Login() {
  const { login, register, user, token } = useAuth();
  const [mode, setMode] = useState('entrar'); // entrar | cadastro | recuperar
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const [justAuthenticated, setJustAuthenticated] = useState(false);

  if (token && user && !justAuthenticated) return <Navigate to="/" replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      if (mode === 'entrar') {
        await login(identifier, password);
        setJustAuthenticated(true);
        setTimeout(() => setJustAuthenticated(false), 620);
      } else if (mode === 'cadastro') {
        await register({ username, email, password, display_name: displayName || username });
        setJustAuthenticated(true);
        setTimeout(() => setJustAuthenticated(false), 620);
      } else if (mode === 'recuperar') {
        const res = await api.post('/auth/forgot-password', { identifier });
        setInfo(
          res.dev_reset_token
            ? `Se uma conta existir, um link de recuperação foi enviado. (Ambiente de desenvolvimento — token: ${res.dev_reset_token})`
            : 'Se uma conta existir com esses dados, enviamos instruções de recuperação.'
        );
      }
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a ação.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`login-scene grain${justAuthenticated ? ' login-scene--authenticated' : ''}`}>
      <div className="login-scene__aurora" aria-hidden="true" />
      <div className="login-scene__particles" aria-hidden="true">
        {Array.from({ length: 14 }).map((_, i) => <span key={i} className={`mote mote-${i % 7}`} />)}
      </div>
      <div className="login-scene__vignette" />

      <div className="login-frame fade-in">
        <header className="login-title">
          <div className="login-title__eyebrow stamp">Arquivo restrito &middot; acesso mediante autorização</div>
          <div className="brandmark">
            <span className="brandmark__word">vendetas</span><span className="brandmark__word brandmark__word--accent">bb</span>
          </div>
          <div className="login-title__rule" />
          <p className="login-title__sub">
            Central de campanha — fichas, dossiês e mapas de investigação do seu grupo.
          </p>
        </header>

        <div className="dossier card">
          <div className="dossier__tab stamp">
            {mode === 'entrar' && 'Identificação'}
            {mode === 'cadastro' && 'Novo Agente'}
            {mode === 'recuperar' && 'Recuperar Acesso'}
          </div>

          <form onSubmit={handleSubmit} className="dossier__form">
            {mode !== 'recuperar' && mode === 'entrar' && (
              <div>
                <label htmlFor="identifier">Usuário ou e-mail</label>
                <input
                  id="identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  required
                />
              </div>
            )}

            {mode === 'cadastro' && (
              <>
                <div>
                  <label htmlFor="username">Nome de usuário</label>
                  <input id="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
                </div>
                <div>
                  <label htmlFor="displayName">Nome de exibição</label>
                  <input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="opcional" />
                </div>
                <div>
                  <label htmlFor="email">E-mail</label>
                  <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
              </>
            )}

            {mode === 'recuperar' && (
              <div>
                <label htmlFor="identifier2">Usuário ou e-mail cadastrado</label>
                <input id="identifier2" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
              </div>
            )}

            {mode !== 'recuperar' && (
              <div>
                <label htmlFor="password">Senha</label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'cadastro' ? 'new-password' : 'current-password'}
                  minLength={8}
                  required
                />
              </div>
            )}

            {error && <div className="error-banner fade-in">{error}</div>}
            {info && <div className="info-banner fade-in">{info}</div>}

            <button type="submit" className="btn btn-solid dossier__submit" disabled={busy || justAuthenticated}>
              {justAuthenticated
                ? '✓ Acesso concedido'
                : busy
                  ? <span className="dossier__spinner" aria-hidden="true" />
                  : mode === 'entrar' ? 'Entrar' : mode === 'cadastro' ? 'Criar conta' : 'Enviar instruções'}
            </button>
          </form>

          <div className="dossier__links">
            {mode === 'entrar' && (
              <>
                <button className="link-btn" onClick={() => { setMode('recuperar'); setError(''); setInfo(''); }}>
                  Esqueci minha senha
                </button>
                <button className="link-btn" onClick={() => { setMode('cadastro'); setError(''); setInfo(''); }}>
                  Criar conta
                </button>
              </>
            )}
            {mode !== 'entrar' && (
              <button className="link-btn" onClick={() => { setMode('entrar'); setError(''); setInfo(''); }}>
                &larr; Voltar para o login
              </button>
            )}
          </div>
        </div>

        <footer className="login-footer stamp">vendetasbb &middot; documento gerado pela Ordem &middot; uso interno</footer>
      </div>
    </div>
  );
}
