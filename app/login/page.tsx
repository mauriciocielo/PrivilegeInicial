'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { store } from '../../lib/store';
import { ScanFace, ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound } from 'lucide-react';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type { User } from '../../lib/store';
import styles from './login.module.css';
import BrandLogo from '../../components/BrandLogo';
import { GoogleLogin } from '@react-oauth/google';
import { toast } from 'sonner';
import { inter as sans, instrumentSerif as serif } from '../fonts';
import { destinoPosLoginUsuario } from '../../lib/rotas-modulos';

function destinoPosLogin(user: { role?: string; allowedRoutes?: string[] } | null | undefined): string {
  return destinoPosLoginUsuario(user);
}

export default function LoginPage() {
  const router = useRouter();

  // Login Padrão (Email/Senha)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Estado Global do form
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loginStep, setLoginStep] = useState<'checking' | 'opening' | 'error' | null>(null);
  const transition = useRef<HTMLDialogElement>(null);
  const submitter = useRef<HTMLButtonElement | null>(null);
  const started = useRef(0);

  function beginTransition(form: HTMLFormElement) {
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    submitter.current = button;
    const rect = button?.getBoundingClientRect();
    const dialog = transition.current;
    if (dialog && rect) {
      dialog.style.setProperty('--origin', `${rect.top}px ${window.innerWidth - rect.right}px ${window.innerHeight - rect.bottom}px ${rect.left}px`);
      dialog.showModal();
    }
    started.current = performance.now();
    setLoginStep('checking');
    setError('');
    setLoading(true);
  }

  function loginFailed(message: string) {
    setError(message);
    setLoginStep('error');
    setLoading(false);
  }

  function dismissFailure() {
    transition.current?.close();
    setLoginStep(null);
    submitter.current?.focus();
  }

  // Estados de Onboarding (Google / Vinculação CNPJ)
  const [requiresCnpj, setRequiresCnpj] = useState(false);
  const [cnpjInput, setCnpjInput] = useState('');
  const [googleUserData, setGoogleUserData] = useState<{ email: string, name: string, picture?: string } | null>(null);
  const [googleCredential, setGoogleCredential] = useState<string | null>(null);

  // Verificação em Duas Etapas (2FA)
  const [twoFactorToken, setTwoFactorToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');

  const [manageKeys, setManageKeys] = useState(false);
  const [code, setCode] = useState('');
  const [supported, setSupported] = useState(false);
  const [apple, setApple] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    setSupported(window.isSecureContext && !!window.PublicKeyCredential);
    setApple(/iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  }, []);

  function toggleKeys() {
    setError('');
    setNotice('');
    setCode('');
    setShowPassword(false);
    setPassword('');
    setManageKeys(value => !value);
  }

  async function passkey(action: 'login' | 'register' | 'revoke') {
    if (loading || (!supported && action !== 'revoke')) return;
    if (action === 'revoke' && !window.confirm('Remover todas as chaves de acesso desta conta? Você ainda poderá entrar com a senha.')) return;
    setLoading(true);
    setError('');
    setNotice('');
    async function request(payload: object) {
      const res = await fetch('/api/auth/passkey', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível concluir. Tente novamente.');
      return data;
    }
    try {
      const { options } = await request(action === 'login' ? { action } : { action, email, password, code });
      if (action === 'revoke') {
        toggleKeys();
        setNotice('Chaves removidas. Você também pode apagá-las no gerenciador do aparelho.');
        return;
      }
      const credential = action === 'register'
        ? await startRegistration({ optionsJSON: options })
        : await startAuthentication({ optionsJSON: options });
      const result = await request({ action: 'verify', credential });
      if (result.registered) {
        toggleKeys();
        setNotice('Chave cadastrada. Entre com sua chave de acesso.');
      } else if (result.requiresTwoFactor) {
        setTwoFactorToken(result.twoFactorToken);
      } else if (result.success && result.user) {
        await finishLogin(result.user);
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'InvalidStateError') setError('Já existe uma chave neste dispositivo. Volte e entre com ela.');
      else if (name === 'NotAllowedError' || name === 'AbortError') setError('A verificação foi cancelada ou expirou. Tente novamente ou entre com sua senha.');
      else setError(err instanceof Error && name === 'Error' ? err.message : 'Chave indisponível. Tente outra vez ou entre com sua senha.');
    } finally {
      setLoading(false);
    }
  }

  async function finishLogin(user: User, welcome = false) {
    store.setCurrentUser(user);
    const first = user.empresaIds?.[0];
    if (user.role === 'cliente') sessionStorage.setItem('cf_empresa_sel', first || '');
    if (first) await store.pullFromServer(first);
    if (welcome) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const remaining = (reduced ? 150 : 600) - (performance.now() - started.current);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      if (!transition.current) return;
      setLoginStep('opening');
      await new Promise(resolve => setTimeout(resolve, 900));
      if (!transition.current) return;
    }
    router.replace(destinoPosLogin(user));
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (manageKeys) return passkey('register');
    beginTransition(e.currentTarget as HTMLFormElement);

    try {
      const res = await fetch('/api/auth/login', {
        signal: AbortSignal.timeout(30000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const result = await res.json();

      if (!res.ok) {
        loginFailed(result.error || 'E-mail ou senha incorretos.');
        return;
      }

      if (result.requiresTwoFactor) {
        transition.current?.close();
        setLoginStep(null);
        setTwoFactorToken(result.twoFactorToken);
        setLoading(false);
        return;
      }

      await finishLogin(result.user, true);
    } catch (err: any) {
      loginFailed('Não foi possível conectar. Confira sua internet e tente novamente.');
    }
  };

  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorToken || loading) return;
    beginTransition(e.currentTarget as HTMLFormElement);

    try {
      const res = await fetch('/api/auth/2fa/verify', {
        signal: AbortSignal.timeout(30000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ twoFactorToken, code: twoFactorCode }),
      });
      const result = await res.json();

      if (!res.ok) {
        loginFailed(result.error || 'Código inválido.');
        return;
      }

      await finishLogin(result.user, true);
    } catch (err) {
      loginFailed('Não foi possível verificar o código. Tente novamente.');
    }
  };

  const handleGoogleSuccess = async (credentialResponse: any) => {
    if (!credentialResponse.credential) return;

    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: credentialResponse.credential }),
      });
      const result = await res.json();

      if (!res.ok) {
        setError(result.error || 'Falha ao processar o login com o Google.');
        setLoading(false);
        return;
      }

      if (result.requiresCnpj) {
        setGoogleCredential(credentialResponse.credential);
        setGoogleUserData({ email: result.email, name: result.name, picture: result.picture });
        setRequiresCnpj(true);
        setLoading(false);
        return;
      }

      if (result.requiresTwoFactor) {
        setTwoFactorToken(result.twoFactorToken);
        setLoading(false);
        return;
      }

      store.saveUser(result.user);
      store.setCurrentUser(result.user);

      if (result.user.role === 'cliente') {
        const allowed = result.user.empresaIds || [];
        sessionStorage.setItem('cf_empresa_sel', allowed[0] || '');
      }

      // Nova funcionalidade: Hidratação de dados no login (Google)
      const empIds = result.user.empresaIds;
      if (empIds && empIds.length > 0) {
        console.log(`[LOGIN-GOOGLE] Disparando pull de dados para empresa: ${empIds[0]}`);
        await store.pullFromServer(empIds[0]);
      }

      router.replace(destinoPosLogin(result.user));
    } catch (err) {
      setError('Falha ao processar o Login com o Google.');
      setLoading(false);
    }
  };

  const handleLinkCnpj = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleUserData || !googleCredential) return;

    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: googleCredential, cnpj: cnpjInput }),
      });
      const result = await res.json();

      if (!res.ok) {
        setError(result.error || 'Nenhuma empresa encontrada com este CNPJ no sistema.');
        setLoading(false);
        return;
      }

      if (result.requiresTwoFactor) {
        setRequiresCnpj(false);
        setTwoFactorToken(result.twoFactorToken);
        setLoading(false);
        return;
      }

      store.saveUser(result.user);
      store.setCurrentUser(result.user);

      if (result.user.role === 'cliente') {
        const allowed = result.user.empresaIds || [];
        sessionStorage.setItem('cf_empresa_sel', allowed[0] || '');
      }

      // Nova funcionalidade: Hidratação de dados no login (Google)
      const empIds = result.user.empresaIds;
      if (empIds && empIds.length > 0) {
        console.log(`[LOGIN-GOOGLE] Disparando pull de dados para empresa: ${empIds[0]}`);
        await store.pullFromServer(empIds[0]);
      }

      router.replace(destinoPosLogin(result.user));
    } catch (err) {
      setError('Falha ao processar vinculação.');
      setLoading(false);
    }
  };

  return (
    <main className={`${styles.portal} ${sans.className}`} data-login={loginStep}>
      <dialog ref={transition} className={styles.transition} aria-labelledby="login-title"
        onCancel={event => {
          event.preventDefault();
          if (loginStep === 'error') dismissFailure();
        }}>
        <div className={styles.connection}>
          <svg className={styles.emblem} viewBox="0 0 100 100" fill="none" aria-hidden="true">
            <circle cx="50" cy="50" r="46" stroke="currentColor" opacity=".3" />
            {loginStep === 'checking' && <circle className={styles.orbit} cx="50" cy="50" r="46" stroke="currentColor" strokeWidth="3" strokeDasharray="90 200" strokeLinecap="round" />}
            <path key={loginStep} className={styles.mark} pathLength="1" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
              d={loginStep === 'opening' ? 'M29 51l14 14 28-31' : loginStep === 'error' ? 'M50 30v25m0 13v2' : 'M32 68V46a18 18 0 0 1 36 0v22M42 68V46a8 8 0 0 1 16 0v22'} />
          </svg>
          <div role="status" aria-live="polite" aria-atomic="true">
            <h2 id="login-title" className={serif.className}>
              {loginStep === 'opening' ? 'Boas-vindas à Privilege!' : loginStep === 'error' ? 'Não foi possível entrar' : 'Conectando…'}
            </h2>
            <p>{loginStep === 'error' ? error : loginStep === 'opening' ? 'Abrindo seu painel…' : twoFactorToken ? 'Verificando seu código…' : 'Verificando seu acesso…'}</p>
          </div>
          {loginStep === 'error' && <button type="button" onClick={dismissFailure}>Tentar novamente</button>}
        </div>
      </dialog>
      <aside className={styles.cover}>
        <Link href="/" className={styles.brand} aria-label="Privilege, início"><BrandLogo size={45} showText={false} /></Link>
        <div className={styles.caption}>
          <span>Clientes e consultores</span>
          <p className={serif.className}>Área<br /><em>exclusiva.</em></p>
        </div>
        <svg className={styles.engraving} aria-hidden="true" viewBox="0 0 640 780" preserveAspectRatio="xMidYMax slice">
          <defs>
            <linearGradient id="brass" x1="0" y1="0" x2="1" y2="0.8">
              <stop stopColor="#a86b6b" /><stop offset=".53" stopColor="#ead6d6" /><stop offset="1" stopColor="#7a4a4a" />
            </linearGradient>
          </defs>
          <g fill="none" stroke="url(#brass)" strokeWidth="1.05">
            {Array.from({ length: 53 }, (_, i) => (
              <path key={i} d={`M ${-215 + i * 10} 820 V ${650 - i * 4} C ${-215 + i * 10} ${370 - i * 4} ${220 + i * 8} ${310 - i * 5} ${220 + i * 8} ${635 - i * 5} V 820`} />
            ))}
          </g>
        </svg>
      </aside>
      <section className={styles.access}>
        <Link className={styles.back} href="/"><ArrowLeft size={15} /> Voltar ao site</Link>
        <div className={styles.form}>
          {!twoFactorToken && !requiresCnpj && <header>
            <h1 className={serif.className}>{manageKeys ? 'Chaves de acesso' : 'Acesse sua conta'}</h1>
            <p>{manageKeys
              ? 'Confirme sua senha para cadastrar uma chave neste aparelho ou remover as chaves da conta.'
              : 'Entre com sua senha ou use uma chave de acesso.'}</p>
          </header>}
          {notice && <p role="status" className={styles.notice}>{notice}</p>}
          {error && !loginStep && <p role="alert" className={styles.error}>{error}</p>}

          {/* FLUXO 0: CÓDIGO DE VERIFICAÇÃO EM DUAS ETAPAS */}
          {twoFactorToken ? (
            <form onSubmit={handleTwoFactorSubmit}>
              <div style={{ textAlign: 'center', marginBottom: 24 }}>
                <h3 style={{ fontSize: 21, marginBottom: 8, color: '#000' }}>Verificação em duas etapas</h3>
                <p style={{ fontSize: 15.5, color: '#525252' }}>
                  Digite o código de 6 dígitos do seu aplicativo autenticador ou código de backup.
                </p>
              </div>

              <div className="form-group" style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 14.5, fontWeight: 600, color: '#171717', marginBottom: 8, display: 'block' }}>Código de Acesso</label>
                <input
                  type="text"
                  autoComplete="one-time-code"
                  className="form-control-custom"
                  placeholder="000000"
                  value={twoFactorCode}
                  onChange={e => setTwoFactorCode(e.target.value)}
                  required
                  autoFocus
                  style={{ textAlign: 'center', letterSpacing: '6px', fontSize: '22px' }}
                />
              </div>

              <button type="submit" className="btn-primary-custom" disabled={loading}>
                {loading ? 'Verificando...' : 'Confirmar Código →'}
              </button>

              <div style={{ marginTop: 20, textAlign: 'center' }}>
                <button
                  type="button"
                  onClick={() => { setTwoFactorToken(null); setTwoFactorCode(''); setError(''); }}
                  style={{ background: 'none', border: 'none', color: '#525252', cursor: 'pointer', fontSize: 15.5, textDecoration: 'underline' }}
                >
                  Voltar para o Login
                </button>
              </div>
            </form>
          ) : requiresCnpj ? (
            <form onSubmit={handleLinkCnpj}>
              <div style={{ textAlign: 'center', marginBottom: 24 }}>
                {googleUserData?.picture && <img src={googleUserData.picture} alt="Avatar" style={{width: 60, height: 60, borderRadius: 30, marginBottom: 12}} />}
                <h3 style={{ fontSize: 21, marginBottom: 8, color: '#000' }}>Olá, {googleUserData?.name}!</h3>
                <p style={{ fontSize: 15.5, color: '#525252' }}>
                  Primeiro acesso detectado. Por favor, informe o CNPJ da sua empresa para vincular:
                </p>
              </div>

              <div className="form-group" style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 14.5, fontWeight: 600, color: '#171717', marginBottom: 8, display: 'block' }}>CNPJ da Empresa</label>
                <input
                  type="text"
                  className="form-control-custom"
                  placeholder="00.000.000/0000-00"
                  value={cnpjInput}
                  onChange={e => setCnpjInput(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <button type="submit" className="btn-primary-custom" disabled={loading}>
                {loading ? 'Verificando...' : 'Vincular Conta →'}
              </button>

              <div style={{ marginTop: 20, textAlign: 'center' }}>
                <button
                  type="button"
                  onClick={() => { setRequiresCnpj(false); setGoogleUserData(null); }}
                  style={{ background: 'none', border: 'none', color: '#525252', cursor: 'pointer', fontSize: 15.5, textDecoration: 'underline' }}
                >
                  Voltar para o Login
                </button>
              </div>
            </form>
          ) : (
            /* FLUXO 2: LOGIN PADRÃO */
            <>
              <form onSubmit={handleLogin}>
                <div className="form-group" style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 14.5, fontWeight: 600, color: '#171717', marginBottom: 8, display: 'block' }} htmlFor="login-email">E-mail</label>
                  <input
                    id="login-email" autoComplete="username" type="email"
                    className="form-control-custom"
                    placeholder="nome@empresa.com.br"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 14.5, fontWeight: 600, color: '#171717', marginBottom: 8, display: 'block' }} htmlFor="login-password">Senha</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      id="login-password" autoComplete="current-password"
                      type={showPassword ? 'text' : 'password'}
                      className="form-control-custom"
                      placeholder="••••••••"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      required
                      style={{ paddingRight: '48px' }}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      onClick={() => setShowPassword(!showPassword)}
                      style={{
                        position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)',
                        background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px',
                        color: '#737373', display: 'flex', alignItems: 'center', justifyContent: 'center'
                      }}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                {manageKeys && <label className={styles.code}>
                  Código do autenticador, se ativado
                  <input className="form-control-custom" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                    value={code} onChange={event => setCode(event.target.value)} placeholder="6 dígitos" />
                </label>}
                <button type="submit" className={`btn-primary-custom ${styles.submit}`} aria-busy={loading} disabled={loading || (manageKeys && !supported)}>
                  {loginStep ? (
                    <span className={styles.loginStatus}>
                      <span className={styles.signal} aria-hidden="true"><i /><i /><i /></span>
                      {loginStep === 'checking' ? 'Verificando acesso…' : 'Abrindo painel…'}
                    </span>
                  ) : (
                    <>{loading ? 'Aguarde…' : manageKeys ? 'Cadastrar chave neste aparelho' : 'Entrar'} <ArrowRight size={18} /></>
                  )}
                </button>
              </form>
              {manageKeys ? (
                <div className={styles.manage}>
                  {!supported && <p role="status">Para cadastrar uma chave, abra o portal em HTTPS em um navegador compatível.</p>}
                  <p>O aparelho confirma sua identidade com Face ID, impressão digital ou PIN. A Privilege não recebe seus dados biométricos.</p>
                  <button disabled={loading} type="button" onClick={() => passkey('revoke')}>Remover todas as chaves</button>
                  <button disabled={loading} type="button" onClick={toggleKeys}>Voltar ao login</button>
                </div>
              ) : <>
                {supported && <button type="button" className={styles.key} disabled={loading} onClick={() => passkey('login')}>
                  <ScanFace size={21} /> {apple ? 'Entrar com Face ID ou chave de acesso' : 'Entrar com chave de acesso'}
                </button>}
                <button type="button" className={styles.settings} disabled={loading} onClick={toggleKeys}>
                  <KeyRound size={14} /> {supported ? 'Configurar Face ID ou chave de acesso' : 'Gerenciar chaves de acesso'}
                </button>
                <div className={styles.divider}>ou</div>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
                 <GoogleLogin
                    onSuccess={handleGoogleSuccess}
                    onError={() => setError('Ocorreu um erro ao conectar com o Google.')}
                    theme="outline"
                    size="large"
                    text="signin_with"
                    shape="rectangular"
                 />
              </div>

              <div style={{ textAlign: 'center' }}>
                <a
                  href="#"
                  onClick={async (e) => {
                    e.preventDefault();
                    const emailToRecover = email || prompt('Digite o seu e-mail cadastrado para recuperar o acesso:');
                    if (!emailToRecover) return;

                    setLoading(true);
                    setError('');
                    try {
                      const res = await fetch('/api/recover-password', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email: emailToRecover })
                      });

                      const result = await res.json();
                      if (res.ok && result.success) {
                        if (result.backup) {
                          store.importBackup(JSON.stringify(result.backup));
                        }

                        toast.success('Verifique seu e-mail para recuperar o acesso.');
                      } else {
                        setError(result.error || 'Erro ao recuperar senha.');
                      }
                    } catch (err) {
                      setError('Erro de conexão ao tentar recuperar senha.');
                    } finally {
                      setLoading(false);
                    }
                  }}
                  style={{ color: '#600000', fontSize: '14px', textDecoration: 'none', fontWeight: 600 }}
                  onMouseOver={e => e.currentTarget.style.textDecoration = 'underline'}
                  onMouseOut={e => e.currentTarget.style.textDecoration = 'none'}
                >
                  Esqueci minha senha
                </a>
              </div>
              </>}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
