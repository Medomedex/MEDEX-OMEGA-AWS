import { useEffect, useMemo, useState } from 'react'
import { beamDeflection, convert, evaluateScientificExpression, quadratic, units, verifyTolerance, type AngleMode } from './engine'
import './App.css'

type Section = 'Dashboard' | 'AI Assistant' | 'Math Engine' | 'Calculator' | 'Unit Validator' | 'Verification' | 'Troubleshooting' | 'Reports' | 'Projects' | 'AWS Amplify'

const navItems: { label: Section; icon: string }[] = [
  { label: 'Dashboard', icon: '◫' }, { label: 'AI Assistant', icon: '✦' },
  { label: 'Math Engine', icon: '∑' }, { label: 'Calculator', icon: '⌗' },
  { label: 'Unit Validator', icon: '⇄' }, { label: 'Verification', icon: '✓' },
  { label: 'Troubleshooting', icon: '⚕' }, { label: 'Reports', icon: '▤' },
  { label: 'Projects', icon: '▦' }, { label: 'AWS Amplify', icon: '☁' },
]

const projects = [
  { name: 'Bridge Retrofitting', tag: 'STRUCTURAL', progress: 78, due: '18 Jan', status: 'On track' },
  { name: 'Pump Efficiency Study', tag: 'MECHANICAL', progress: 54, due: '22 Jan', status: 'Review' },
  { name: 'Substation Load Analysis', tag: 'ELECTRICAL', progress: 91, due: '12 Jan', status: 'On track' },
]

function App() {
  const [active, setActive] = useState<Section>('Dashboard')
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'guest'>('login')
  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [authUser, setAuthUser] = useState<{ name: string; email?: string; kind: 'user' | 'guest' } | null>(null)
  const [usageRemaining, setUsageRemaining] = useState<number | null>(null)
  const [assistantInput, setAssistantInput] = useState('')
  const [assistantReply, setAssistantReply] = useState('Ready for an engineering query. Use measured assumptions and preserve units.')
  const [assistantMode, setAssistantMode] = useState<'offline' | 'online'>('offline')
  const [assistantNotice, setAssistantNotice] = useState('Offline deterministic mode: no external AI model is contacted.')
  const [attachBeam, setAttachBeam] = useState(false)
  const [beamLoad, setBeamLoad] = useState('5000')
  const [beamLength, setBeamLength] = useState('4')
  const [a, setA] = useState('1')
  const [b, setB] = useState('-5')
  const [c, setC] = useState('6')
  const [fromUnit, setFromUnit] = useState('kN')
  const [toUnit, setToUnit] = useState('N')
  const [convertValue, setConvertValue] = useState('12.5')
  const [reference, setReference] = useState('12.48')
  const [calculated, setCalculated] = useState('12.5')
  const [tolerance, setTolerance] = useState('1')

  useEffect(() => {
    refreshAuth()
  }, [])

  const refreshAuth = async () => {
    try {
      const response = await fetch('/api/auth/me', { credentials: 'include' })
      const body = await response.json()
      setAuthUser(body.authenticated ? body.user : null)
      if (body.authenticated) {
        const usageResponse = await fetch('/api/usage', { credentials: 'include' })
        const usage = await usageResponse.json()
        setUsageRemaining(typeof usage.remaining === 'number' ? usage.remaining : null)
      } else {
        setUsageRemaining(null)
      }
    } catch {
      setAuthUser(null)
      setUsageRemaining(null)
    }
  }

  const submitAuth = async () => {
    setAuthMessage('')
    try {
      let response: Response
      if (authMode === 'guest') {
        response = await fetch('/api/auth/guest', { method: 'POST', credentials: 'include' })
      } else {
        const body = authMode === 'register'
          ? { name: authName, email: authEmail, password: authPassword }
          : { email: authEmail, password: authPassword }
        response = await fetch(`/api/auth/${authMode}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      }
      const body = await response.json()
      if (!response.ok) {
        setAuthMessage(body.error ?? 'Authentication could not be completed')
        return
      }
      setAuthUser(body.user)
      setAuthOpen(false)
      setAuthPassword('')
      await refreshAuth()
    } catch {
      setAuthMessage('The sign-in service is unavailable. Offline engineering tools remain available.')
    }
  }

  const logout = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }) } catch { /* Session is cleared locally on reload. */ }
    setAuthUser(null)
    setUsageRemaining(null)
  }

  const convertResult = useMemo(() => {
    try { return convert(Number(convertValue), fromUnit, toUnit).toPrecision(8) }
    catch (error) { return error instanceof Error ? error.message : 'Invalid conversion' }
  }, [convertValue, fromUnit, toUnit])

  const mathResult = useMemo(() => {
    try { return quadratic(Number(a), Number(b), Number(c)) }
    catch (error) { return { discriminant: 0, roots: [], complex: false, error: error instanceof Error ? error.message : 'Invalid values' } }
  }, [a, b, c])

  const verification = useMemo(() => {
    try { return verifyTolerance(Number(calculated), Number(reference), Number(tolerance)) }
    catch { return null }
  }, [calculated, reference, tolerance])

  const askAssistant = async () => {
    const query = assistantInput.trim()
    if (!query) return
    const math = attachBeam
      ? {
          type: 'beam' as const,
          loadN: Number(beamLoad),
          lengthM: Number(beamLength),
          youngModulusPa: 200000000000,
          inertiaM4: 0.0001,
        }
      : undefined
    try {
      const response = await fetch('/api/ai', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: query, mode: assistantMode, math }),
      })
      const body = await response.json()
      if (!response.ok) {
        if (response.status === 401) {
          setAssistantReply('Sign in or continue as a hackathon guest before using live AI.')
          setAssistantNotice('Live AI access is protected. Offline engineering tools remain available.')
          setAuthOpen(true)
        } else if (response.status === 429) {
          setAssistantReply('The AI usage limit or concurrency limit has been reached.')
          setAssistantNotice('Live AI paused. You can continue with offline engineering tools.')
        } else {
          setAssistantReply(body.error ?? 'The live AI service could not complete this request.')
          setAssistantNotice('Offline fallback remains available.')
        }
        return
      }
      setAssistantReply(body.answer)
      setAssistantNotice(body.notice)
      await refreshAuth()
    } catch {
      setAssistantReply('The local AI gateway is unavailable. Use the offline module or start the server with npm run dev.')
      setAssistantNotice('Network fallback: offline operating mode is preserved.')
      return
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">MΩ</div><div><strong>MEDEX</strong><span>OMEGA</span></div></div>
        <nav>{navItems.map((item) => <button key={item.label} className={active === item.label ? 'nav-item active' : 'nav-item'} onClick={() => setActive(item.label)}><span className="nav-icon">{item.icon}</span>{item.label}</button>)}</nav>
        <div className="system-status"><span className="status-dot"></span><div><b>System nominal</b><small>Local workspace</small></div></div>
      </aside>
      <main>
        <header className="topbar"><div className="breadcrumbs"><span>WORKSPACE</span><b>/</b>{active}</div><div className="top-actions"><button className="icon-button" aria-label="Notifications">◉</button><button className="profile auth-profile" onClick={() => setAuthOpen(true)}><div className="avatar">{authUser ? authUser.name.slice(0, 2).toUpperCase() : 'G'}</div><div><b>{authUser ? authUser.name : 'Guest access'}</b><small>{authUser ? (authUser.kind === 'guest' ? 'Guest session' : 'Registered user') : 'Sign in required'}{usageRemaining !== null ? ` · ${usageRemaining} AI uses` : ''}</small></div></button>{authUser && <button className="logout-button" onClick={logout} aria-label="Sign out">Logout</button>}</div></header>
        <div className="content">
          {active === 'Dashboard' && <Dashboard setActive={setActive} />}
          {active === 'AI Assistant' && <section><PageHeading eyebrow="ASSISTANT" title="Engineering AI Assistant" subtitle="Professional engineering, mathematics, technology and productivity support." /><div className="grid two"><div className="panel chat-panel"><div className="mode-label">{assistantNotice}</div><div className="assistant-controls"><label>Operating mode<select value={assistantMode} onChange={(event) => setAssistantMode(event.target.value as 'offline' | 'online')}><option value="offline">Offline deterministic</option><option value="online">Authorized Bedrock request</option></select></label><label className="attach-check"><input type="checkbox" checked={attachBeam} onChange={(event) => setAttachBeam(event.target.checked)} /> Attach beam verification</label>{attachBeam && <div className="beam-controls"><label>Load N<input value={beamLoad} onChange={(event) => setBeamLoad(event.target.value)} /></label><label>Length m<input value={beamLength} onChange={(event) => setBeamLength(event.target.value)} /></label></div>}</div><div className="chat-message"><span className="ai-avatar">Ω</span><p>{assistantReply}</p></div>{assistantInput && <div className="chat-message user"><span>AE</span><p>{assistantInput}</p></div>}<div className="chat-input"><input value={assistantInput} onChange={(event) => setAssistantInput(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && askAssistant()} placeholder="Ask in Bosnian, German or English..." /><button onClick={askAssistant}>Send ↗</button></div></div><div className="panel"><SectionTitle title="Session safeguards" /><div className="safeguards"><b>Operating model</b><p>Amazon Bedrock GPT-OSS 20B in eu-north-1, limited to authorized requests and 512 output tokens.</p><b>Scope</b><p>Engineering, mathematics, technology and productivity. Not a medical assistant.</p><b>Human review required</b><p>Results require independent engineering verification.</p><b>Security boundary</b><p>AWS credentials remain server-side. AI-generated text cannot execute code.</p></div></div></div></section>}
          {active === 'Math Engine' && <section><PageHeading eyebrow="ANALYSIS" title="Mathematical Engine" subtitle="Deterministic engineering formulas." /><div className="grid two"><div className="panel"><SectionTitle title="Quadratic solution" /><div className="equation">ax² + bx + c = 0</div><div className="input-grid"><label>a<input value={a} onChange={(e) => setA(e.target.value)} /></label><label>b<input value={b} onChange={(e) => setB(e.target.value)} /></label><label>c<input value={c} onChange={(e) => setC(e.target.value)} /></label></div><div className="result-card"><small>DISCRIMINANT</small><strong>{mathResult.discriminant}</strong><small>REAL ROOTS</small><strong>{mathResult.roots.length ? mathResult.roots.map((root) => root.toFixed(6)).join(', ') : ('error' in mathResult ? mathResult.error : 'Complex roots')}</strong></div></div><div className="panel"><SectionTitle title="Beam deflection" /><BeamDeflection /></div></div></section>}
          {active === 'Calculator' && <ScientificCalculator />}
          {active === 'Unit Validator' && <section><PageHeading eyebrow="VALIDATION" title="Unit Validator" subtitle="Dimensional-family conversion with explicit safeguards." /><div className="panel convert-panel"><div className="convert-row"><label>Value<input value={convertValue} onChange={(e) => setConvertValue(e.target.value)} /></label><label>From<select value={fromUnit} onChange={(e) => setFromUnit(e.target.value)}>{Object.keys(units).map((unit) => <option key={unit}>{unit}</option>)}</select></label><span>→</span><label>To<select value={toUnit} onChange={(e) => setToUnit(e.target.value)}>{Object.keys(units).map((unit) => <option key={unit}>{unit}</option>)}</select></label></div><div className="conversion-result"><small>CONVERTED VALUE</small><strong>{convertResult}</strong><span>{toUnit}</span></div></div></section>}
          {active === 'Verification' && <section><PageHeading eyebrow="QUALITY" title="Result Verification" subtitle="Compare independent or calculated values against a reference." /><div className="grid two"><div className="panel"><SectionTitle title="Tolerance check" /><div className="input-grid"><label>Calculated<input value={calculated} onChange={(e) => setCalculated(e.target.value)} /></label><label>Reference<input value={reference} onChange={(e) => setReference(e.target.value)} /></label><label>Tolerance %<input value={tolerance} onChange={(e) => setTolerance(e.target.value)} /></label></div></div><div className={`panel verification-card ${verification?.passed ? 'passed' : 'failed'}`}><small>VERIFICATION STATUS</small><strong>{verification ? (verification.passed ? 'PASS' : 'FAIL') : 'INVALID'}</strong>{verification && <><span>{verification.percentError.toFixed(3)}% error</span><span>{verification.difference.toExponential(3)} absolute difference</span></>}</div></div></section>}
          {active === 'Troubleshooting' && <Troubleshooting />}
          {active === 'Reports' && <Reports />}
          {active === 'Projects' && <Projects />}
          {active === 'AWS Amplify' && <Amplify />}
        </div>
      </main>
      {authOpen && (
        <div className="auth-overlay" role="dialog" aria-modal="true" aria-label="MEDEX OMEGA access">
          <div className="auth-modal">
            <button className="auth-close" onClick={() => setAuthOpen(false)} aria-label="Close authentication">×</button>
            <div className="auth-brand"><div className="brand-mark">MΩ</div><div><b>MEDEX OMEGA</b><small>Secure workspace access</small></div></div>
            {authUser ? (
              <div className="auth-current"><b>{authUser.name}</b><span>{authUser.kind === 'guest' ? 'Limited hackathon guest session' : authUser.email}</span>{usageRemaining !== null && <span>{usageRemaining} live AI requests remaining today</span>}<button className="primary" onClick={logout}>Sign out</button></div>
            ) : (
              <>
                <div className="auth-tabs"><button className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')}>Sign in</button><button className={authMode === 'register' ? 'active' : ''} onClick={() => setAuthMode('register')}>Register</button><button className={authMode === 'guest' ? 'active' : ''} onClick={() => setAuthMode('guest')}>Judge guest</button></div>
                {authMode === 'guest' ? (
                  <div className="guest-access"><p>Use limited, non-admin judge access. Live usage is capped and monitored.</p><button className="primary" onClick={submitAuth}>Continue as hackathon judge</button></div>
                ) : (
                  <div className="auth-fields">{authMode === 'register' && <label>Name<input value={authName} onChange={(event) => setAuthName(event.target.value)} autoComplete="name" /></label>}<label>Email<input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} autoComplete="email" /></label><label>Password<input type="password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} /></label><button className="primary" onClick={submitAuth}>{authMode === 'register' ? 'Create account' : 'Sign in'}</button></div>
                )}
                {authMessage && <p className="auth-error" role="alert">{authMessage}</p>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function ScientificCalculator() {
  const [expression, setExpression] = useState('1200')
  const [result, setResult] = useState<string | null>('1,200')
  const [error, setError] = useState('')
  const [angleMode, setAngleMode] = useState<AngleMode>('RAD')
  const [memory, setMemory] = useState<number | null>(null)
  const [history, setHistory] = useState<{ expression: string; result: string }[]>([])

  const formatResult = (value: number) => {
    if (value !== 0 && (Math.abs(value) >= 1e12 || Math.abs(value) < 1e-9)) {
      return value.toExponential(10).replace(/\.?0+e/, 'e')
    }
    return Number(value.toPrecision(15)).toLocaleString(undefined, { maximumFractionDigits: 12 })
  }

  const evaluate = () => {
    try {
      const value = evaluateScientificExpression(expression, angleMode)
      const formatted = formatResult(value)
      setResult(formatted)
      setError('')
      setHistory((items) => [{ expression, result: formatted }, ...items].slice(0, 20))
    } catch (caught) {
      setResult(null)
      setError(caught instanceof Error ? caught.message : 'Invalid expression')
    }
  }

  const changeExpression = (next: string) => {
    setExpression(next)
    setResult(null)
    setError('')
  }

  const append = (value: string) => changeExpression(expression + value)

  const buttonAction = (label: string) => {
    if (label === 'AC') { changeExpression(''); setResult(null); setError(''); return }
    if (label === 'CE') { changeExpression(''); return }
    if (label === 'DEL') { changeExpression(expression.slice(0, -1)); return }
    if (label === '±') {
      if (!expression) return
      changeExpression(expression.startsWith('-') ? expression.slice(1) : `-${expression}`)
      return
    }
    if (label === '=') { evaluate(); return }
    if (label === 'MC') { setMemory(null); return }
    if (label === 'MR') { if (memory !== null) changeExpression(expression + String(memory)); return }
    if (label === 'MS') {
      try { setMemory(evaluateScientificExpression(expression, angleMode)); setError('') }
      catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Invalid expression') }
      return
    }
    if (label === 'M+') {
      try { setMemory((memory ?? 0) + evaluateScientificExpression(expression, angleMode)); setError('') }
      catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Invalid expression') }
      return
    }
    if (label === 'M-') {
      try { setMemory((memory ?? 0) - evaluateScientificExpression(expression, angleMode)); setError('') }
      catch (caught) { setResult(null); setError(caught instanceof Error ? caught.message : 'Invalid expression') }
      return
    }
    if (label === 'copy') {
      if (result) void navigator.clipboard?.writeText(result)
      return
    }
    const scientific: Record<string, string> = {
      '√': 'sqrt(', '∛': 'cbrt(', 'x²': 'square(', 'x³': 'cube(', '1/x': 'reciprocal(', '|x|': 'abs(',
      sin: 'sin(', cos: 'cos(', tan: 'tan(', asin: 'asin(', acos: 'acos(', atan: 'atan(',
      'log': 'log(', ln: 'ln(', exp: 'exp(', 'π': 'pi', 'e': 'e', '!': '!', '%': '%', '^': '^',
    }
    append(scientific[label] ?? label)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === '=') { event.preventDefault(); evaluate() }
      if (event.key === 'Escape') { changeExpression(''); setResult(null); setError('') }
      if (event.key === 'Backspace' && document.activeElement?.getAttribute('aria-label') !== 'EXPRESSION') {
        changeExpression(expression.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const keys = [
    'MC','MR','M+','M-','MS','AC','CE','DEL','±','%',
    '√','∛','x²','x³','^','1/x','|x|','sin','cos','tan',
    'asin','acos','atan','log','ln','exp','π','e','(',')','!',
    '7','8','9','÷','4','5','6','×','1','2','3','−','0','.','+','='
  ]

  return (
    <section><PageHeading eyebrow="TOOLS" title="Engineering Scientific Calculator" subtitle="Safe expression evaluation with independent numerical safeguards." />
      <div className="grid scientific-grid">
        <div className="panel scientific-panel">
          <div className="calculator-display">
            <div className="calculator-toolbar"><button onClick={() => setAngleMode(angleMode === 'RAD' ? 'DEG' : 'RAD')}>{angleMode}</button><button onClick={() => buttonAction('copy')}>Copy</button></div>
            <input aria-label="EXPRESSION" value={expression} onChange={(event) => changeExpression(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') evaluate() }} spellCheck={false} />
            {error ? <strong className="calculator-error" role="alert">{error}</strong> : <strong>{result ?? '—'}</strong>}
          </div>
          <div className="scientific-keypad">{keys.map((key) => <button key={key} className={key === '=' ? 'equals-key' : ''} onClick={() => buttonAction(key)}>{key}</button>)}</div>
        </div>
        <div className="panel history-panel"><SectionTitle title="Calculation history" /><div className="history-actions"><button onClick={() => setHistory([])}>Clear history</button>{memory !== null && <span>Memory: {formatResult(memory)}</span>}</div><div className="history-list">{history.length === 0 ? <p>No calculations yet</p> : history.map((item, index) => <button key={`${item.expression}-${index}`} onClick={() => changeExpression(item.expression)}><span>{item.expression}</span><b>{item.result}</b></button>)}</div></div>
      </div>
    </section>
  )
}

function PageHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) { return <div className="page-heading"><div><small>{eyebrow}</small><h1>{title}</h1><p>{subtitle}</p></div></div> }
function SectionTitle({ title }: { title: string }) { return <div className="section-title"><h2>{title}</h2><button aria-label="More options">•••</button></div> }

function Dashboard({ setActive }: { setActive: (section: Section) => void }) {
  return <section><PageHeading eyebrow="COMMAND CENTER" title="Engineering Dashboard" subtitle="Project telemetry and technical operations." /><div className="metric-grid"><Metric label="Active Projects" value="12" detail="+2 this month" /><Metric label="Calculations" value="248" detail="This quarter" /><Metric label="Verified Results" value="94.8%" detail="+3.2% accuracy" /><Metric label="Open Reviews" value="7" detail="3 priority" /></div><div className="grid dashboard-grid"><div className="panel project-table"><SectionTitle title="Active projects" /><table><thead><tr><th>Project</th><th>Progress</th><th>Due</th><th>Status</th></tr></thead><tbody>{projects.map((project) => <tr key={project.name}><td><b>{project.name}</b><small>{project.tag}</small></td><td><div className="progress"><span style={{ width: `${project.progress}%` }}></span></div><b>{project.progress}%</b></td><td>{project.due}</td><td><span className="tag">{project.status}</span></td></tr>)}</tbody></table></div><div className="panel activity"><SectionTitle title="Recent activity" /><Activity text="Beam deflection calculated" meta="Structural Lab · 12 min ago" /><Activity text="Unit set verified" meta="Unit Validator · 38 min ago" /><Activity text="Technical report drafted" meta="Reports · 1 hr ago" /></div></div><div className="quick-actions"><button onClick={() => setActive('AI Assistant')}>Ask Engineering AI <span>→</span></button><button onClick={() => setActive('Calculator')}>Open Calculator <span>→</span></button><button onClick={() => setActive('Reports')}>Generate Report <span>→</span></button></div></section>
}
function Metric({ label, value, detail }: { label: string; value: string; detail: string }) { return <div className="metric panel"><small>{label}</small><strong>{value}</strong><span>{detail}</span></div> }
function Activity({ text, meta }: { text: string; meta: string }) { return <div className="activity-row"><span>✓</span><div><b>{text}</b><small>{meta}</small></div></div> }

function BeamDeflection() {
  const [load, setLoad] = useState('5000'), [length, setLength] = useState('4'), [modulus, setModulus] = useState('200000000000'), [inertia, setInertia] = useState('0.0001')
  const result = useMemo(() => { try { return beamDeflection(Number(load), Number(length), Number(modulus), Number(inertia)) } catch { return null } }, [load, length, modulus, inertia])
  return <><div className="input-grid"><label>Load (N)<input value={load} onChange={(e) => setLoad(e.target.value)} /></label><label>Length (m)<input value={length} onChange={(e) => setLength(e.target.value)} /></label><label>E (Pa)<input value={modulus} onChange={(e) => setModulus(e.target.value)} /></label><label>I (m⁴)<input value={inertia} onChange={(e) => setInertia(e.target.value)} /></label></div><div className="result-card"><small>CENTRAL DEFLECTION</small><strong>{result ? `${(result * 1000).toFixed(6)} mm` : 'Invalid inputs'}</strong></div></>
}

function Troubleshooting() {
  const [issue, setIssue] = useState('Calculation mismatch')
  const steps: Record<string, string[]> = { 'Calculation mismatch': ['Confirm every input unit', 'Recalculate in base SI units', 'Compare against an independent method'], 'Unexpected deflection': ['Verify boundary conditions', 'Check load position and beam orientation', 'Confirm E and I inputs'], 'Unit conversion error': ['Identify the dimensional family', 'Check source and target factors', 'Validate by round-trip conversion'] }
  return <section><PageHeading eyebrow="SUPPORT" title="Technical Troubleshooting" subtitle="Structured fault isolation for engineering workflows." /><div className="grid two"><div className="panel"><SectionTitle title="Select symptom" /><div className="symptom-list">{Object.keys(steps).map((item) => <button key={item} className={issue === item ? 'selected' : ''} onClick={() => setIssue(item)}>{item}</button>)}</div></div><div className="panel"><SectionTitle title="Resolution sequence" /><ol className="resolution">{steps[issue].map((step) => <li key={step}>{step}</li>)}</ol></div></div></section>
}

function Reports() {
  const [title, setTitle] = useState('Structural Analysis Report'), [summary, setSummary] = useState('Preliminary analysis prepared for engineering review.'), [generated, setGenerated] = useState(false), [reportError, setReportError] = useState('')
  const generate = () => {
    if (!title.trim()) { setReportError('Report title is required'); setGenerated(false); return }
    if (!summary.trim()) { setReportError('Executive summary is required'); setGenerated(false); return }
    setReportError('')
    setGenerated(true)
  }
  return <section><PageHeading eyebrow="DOCUMENTATION" title="Technical Report Generator" subtitle="Generate a structured engineering report shell locally." /><div className="grid two"><div className="panel"><SectionTitle title="Report details" /><label className="field">Title<input value={title} onChange={(e) => setTitle(e.target.value)} /></label><label className="field">Executive summary<textarea value={summary} onChange={(e) => setSummary(e.target.value)} /></label>{reportError && <div className="report-error" role="alert">{reportError}</div>}<button className="primary" onClick={generate}>Generate report</button></div><div className="panel report-preview"><small>REPORT PREVIEW</small><h2>{generated ? title : 'Report not generated'}</h2>{generated && <><p>{summary}</p><h3>1. Scope</h3><p>Analysis scope, assumptions and source data.</p><h3>2. Method</h3><p>Formulas and validation approach.</p><h3>3. Review status</h3><p>Pending independent engineering approval.</p></>}</div></div></section>
}

function Projects() { return <section><PageHeading eyebrow="PORTFOLIO" title="Project Management" subtitle="Plan, review and track engineering work." /><div className="grid project-cards">{projects.map((project) => <div className="panel project-card" key={project.name}><div><span className="tag">{project.tag}</span><b>{project.status}</b></div><h2>{project.name}</h2><div className="progress"><span style={{ width: `${project.progress}%` }}></span></div><footer><span>{project.progress}% complete</span><span>Due {project.due}</span></footer></div>)}</div></section> }

function Amplify() { return <section><PageHeading eyebrow="CLOUD INTEGRATION" title="AWS Amplify" subtitle="Local Gen 3 integration configuration and deployment readiness." /><div className="grid two"><div className="panel amplify-status"><div className="aws-mark">aWS</div><div><small>AMPLIFY GEN 3</small><h2>Local readiness</h2><p>No cloud resources or deployments have been created.</p></div></div><div className="panel"><SectionTitle title="Deployment gate" /><div className="deployment-checks"><span><b>✓</b> Static build configuration</span><span><b>✓</b> SPA fallback planned</span><span><b>○</b> AWS credentials pending explicit deployment</span></div></div></div></section> }

export default App
