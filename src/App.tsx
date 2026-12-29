import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { beamDeflection, convert, evaluateScientificExpression, quadratic, units, verifyTolerance, type AngleMode } from './engine'
import './App.css'

type Section = 'Dashboard' | 'AI Assistant' | 'Math Engine' | 'Calculator' | 'Unit Validator' | 'Verification' | 'Troubleshooting' | 'Reports' | 'Projects' | 'AWS Amplify'
type AssistantMessage = {
  role: 'user' | 'assistant'
  content: string
  source?: 'bedrock' | 'offline' | 'fallback' | 'error'
}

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
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'guest' | 'confirm'>('login')
  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authCode, setAuthCode] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [authMessageSuccess, setAuthMessageSuccess] = useState(false)
  const [authUser, setAuthUser] = useState<{ name: string; email?: string; kind: 'user' | 'guest' } | null>(null)
  const [usageRemaining, setUsageRemaining] = useState<number | null>(null)
  const [usageResetAt, setUsageResetAt] = useState<string | null>(null)
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false)
  const [deleteEmail, setDeleteEmail] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [assistantInput, setAssistantInput] = useState('')
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([
    { role: 'assistant', content: 'Ready to help with engineering, mathematics, technology or productivity questions. What would you like to work on?', source: 'offline' },
  ])
  const [assistantSending, setAssistantSending] = useState(false)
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
        setUsageResetAt(typeof usage.resetAt === 'string' ? usage.resetAt : null)
      } else {
        setUsageRemaining(null)
        setUsageResetAt(null)
      }
    } catch {
      setAuthUser(null)
      setUsageRemaining(null)
      setUsageResetAt(null)
    }
  }

  const submitAuth = async () => {
    setAuthMessage('')
    setAuthMessageSuccess(false)
    try {
      let response: Response
      if (authMode === 'guest') {
        response = await fetch('/api/auth/guest', { method: 'POST', credentials: 'include' })
      } else {
        const body = authMode === 'register'
          ? { name: authName, email: authEmail, password: authPassword }
          : authMode === 'confirm' ? { email: authEmail, code: authCode }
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
      if (body.confirmationRequired) {
        setAuthMode('confirm'); setAuthPassword(''); setAuthCode('')
        setAuthMessage('Check your email for the confirmation code.'); setAuthMessageSuccess(true); return
      }
      if (body.confirmed) {
        setAuthMode('login'); setAuthCode(''); setAuthMessage('Email confirmed. Sign in with your password.'); setAuthMessageSuccess(true); return
      }
      if (!body.user) { setAuthMessage('Authentication did not return a session.'); return }
      setAuthUser(body.user)
      setAuthOpen(false)
      setAuthPassword('')
      await refreshAuth()
    } catch {
      setAuthMessage('The sign-in service is unavailable. Offline engineering tools remain available.')
    }
  }

  const logout = async () => {
    try { const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }); if (!response.ok) throw new Error('Logout failed') } catch { setAuthOpen(true); setAuthMessage('Sign-out could not be confirmed. Retry when the service is available.'); setAuthMessageSuccess(false); return }
    setAuthUser(null)
    setUsageRemaining(null)
    setUsageResetAt(null)
  }

  const deleteAccount = async () => {
    setAuthMessage('')
    setAuthMessageSuccess(false)
    try {
      const response = await fetch('/api/auth/delete', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: deleteEmail, password: deletePassword, confirmation: deleteConfirmation }),
      })
      const body = await response.json()
      if (!response.ok) {
        setAuthMessage(body.error ?? 'Account deletion could not be completed')
        return
      }
      setAuthUser(null)
      setUsageRemaining(null)
      setUsageResetAt(null)
      setAuthPassword('')
      setDeletePassword('')
      setDeleteConfirmation('')
      setDeleteAccountOpen(false)
      setAuthMessage('Your account and active sessions have been deleted.')
      setAuthMessageSuccess(true)
    } catch {
      setAuthMessage('The account service is unavailable. Please retry later.')
    }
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
    if (!query || assistantSending) return
    const asksForBeamCalculation = /\b(calculate|compute|determine|find|what is|verify|check|analy[sz]e|estimate|work out)\b/i.test(query)
    const math = attachBeam && asksForBeamCalculation && /\b(beam|deflection)\b/i.test(query)
      ? {
          type: 'beam' as const,
          loadN: Number(beamLoad),
          lengthM: Number(beamLength),
          youngModulusPa: 200000000000,
          inertiaM4: 0.0001,
        }
      : undefined
    setAssistantMessages((messages) => [...messages, { role: 'user', content: query }])
    setAssistantSending(true)
    try {
      const response = await fetch('/api/ai', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: query,
          mode: assistantMode,
          math,
          history: assistantMessages
            .filter((message) => message.source !== 'error')
            .slice(-6)
            .map(({ role, content }) => ({ role, content: content.slice(-1200) })),
        }),
      })
      const body = await response.json()
      if (!response.ok) {
        let message: string
        if (response.status === 401) {
          message = 'Please sign in or continue as a hackathon guest to use live AI.'
          setAssistantNotice('Live AI access is protected. Offline engineering tools remain available.')
          setAuthOpen(true)
        } else if (response.status === 429) {
          message = 'The live AI usage or request limit has been reached. Try again later or switch to offline mode.'
          setAssistantNotice('Live AI paused. You can continue with offline engineering tools.')
        } else {
          message = 'The AI service could not complete this request. Please try again or use offline mode.'
          setAssistantNotice('Offline fallback remains available.')
        }
        setAssistantMessages((messages) => [...messages, { role: 'assistant', content: message, source: 'error' }])
        return
      }
      if (typeof body.answer !== 'string' || typeof body.mode !== 'string') {
        throw new Error('The AI service returned an invalid response')
      }
      const source = body.mode === 'online' && body.provider === 'amazon-bedrock'
        ? 'bedrock'
        : body.fallback
          ? 'fallback'
          : 'offline'
      setAssistantMessages((messages) => [...messages, { role: 'assistant', content: body.answer, source }])
      setAssistantNotice(typeof body.notice === 'string' ? body.notice : 'Response received.')
      setAssistantInput((current) => current === query ? '' : current)
      await refreshAuth()
    } catch {
      setAssistantMessages((messages) => [...messages, {
        role: 'assistant',
        content: 'The AI service is unavailable. Please try again or continue with offline engineering tools.',
        source: 'error',
      }])
      setAssistantNotice('Network fallback: offline operating mode is preserved.')
    } finally {
      setAssistantSending(false)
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
        <header className="topbar"><div className="breadcrumbs"><span>WORKSPACE</span><b>/</b>{active}</div><div className="top-actions"><button className="icon-button" aria-label="Notifications">◉</button><button className="profile auth-profile" onClick={() => setAuthOpen(true)}><div className="avatar">{authUser ? authUser.name.slice(0, 2).toUpperCase() : 'G'}</div><div><b>{authUser ? authUser.name : 'Guest access'}</b><small>{authUser ? (authUser.kind === 'guest' ? 'Guest session' : 'Registered user') : 'Sign in required'}{usageRemaining !== null ? ` · ${usageRemaining} AI uses left` : ''}</small></div></button>{authUser && <button className="logout-button" onClick={logout} aria-label="Sign out">Logout</button>}</div></header>
        <div className="content">
          {active === 'Dashboard' && <Dashboard setActive={setActive} />}
          {active === 'AI Assistant' && <section><PageHeading eyebrow="ASSISTANT" title="Engineering AI Assistant" subtitle="Professional engineering, mathematics, technology and productivity support." /><div className="grid two"><div className="panel chat-panel"><div className="mode-label">{assistantNotice}</div><div className="assistant-controls"><label>Operating mode<select value={assistantMode} onChange={(event) => setAssistantMode(event.target.value as 'offline' | 'online')}><option value="offline">Offline deterministic</option><option value="online">Authorized Bedrock request</option></select></label><label className="attach-check"><input type="checkbox" checked={attachBeam} onChange={(event) => setAttachBeam(event.target.checked)} /> Attach beam verification</label>{attachBeam && <div className="beam-controls"><label>Load N<input value={beamLoad} onChange={(event) => setBeamLoad(event.target.value)} /></label><label>Length m<input value={beamLength} onChange={(event) => setBeamLength(event.target.value)} /></label></div>}</div><div className="chat-transcript" aria-live="polite">{assistantMessages.map((message, index) => <div key={`${message.role}-${index}`} className={`chat-message ${message.role === 'user' ? 'user' : ''}`}><span className={message.role === 'assistant' ? 'ai-avatar' : ''}>{message.role === 'assistant' ? 'Ω' : 'ME'}</span><div className="chat-bubble">{message.role === 'assistant' && <small className={`message-source ${message.source ?? 'offline'}`}>{message.source === 'bedrock' ? 'Amazon Bedrock · live inference' : message.source === 'fallback' ? 'Offline deterministic fallback · not live AI' : message.source === 'error' ? 'Request status' : 'Offline deterministic · not live AI'}</small>}<MarkdownMessage content={message.content} /></div></div>)}{assistantSending && <div className="assistant-pending" role="status">Preparing a response…</div>}</div><form className="chat-input" onSubmit={(event) => { event.preventDefault(); void askAssistant() }}><textarea aria-label="Message" value={assistantInput} onChange={(event) => setAssistantInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void askAssistant() } }} placeholder="Ask in Bosnian, German or English..." rows={1} /><button type="submit" disabled={assistantSending || !assistantInput.trim()}>{assistantSending ? 'Working…' : 'Send ↗'}</button></form></div><div className="panel"><SectionTitle title="Session safeguards" /><div className="safeguards"><b>Operating model</b><p>Amazon Bedrock GPT-OSS 20B in eu-north-1, limited to authorized requests and 512 output tokens.</p><b>Scope</b><p>Engineering, mathematics, technology and productivity. Not a medical assistant.</p><b>Human review required</b><p>Results require independent engineering verification.</p><b>Security boundary</b><p>AWS credentials remain server-side. AI-generated text cannot execute code.</p></div></div></div></section>}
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
              <div className="auth-current"><b>{authUser.name}</b><span>{authUser.kind === 'guest' ? 'Limited hackathon guest session' : authUser.email}</span>{usageRemaining !== null && <span>{usageRemaining} live AI requests remaining today{usageResetAt ? ` · resets ${new Date(usageResetAt).toLocaleString('en-GB', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })} UTC` : ''}</span>}<button className="primary" onClick={logout}>Sign out</button>{authUser.kind === 'user' && <><button className="danger-button" onClick={() => setDeleteAccountOpen((open) => !open)}>Delete account</button>{deleteAccountOpen && <form className="delete-account-form" aria-label="Account deletion" onSubmit={(event) => { event.preventDefault(); void deleteAccount() }}><p>This permanently removes the account and revokes its active sessions.</p><label>Confirm email<input type="email" autoComplete="email" value={deleteEmail} onChange={(event) => setDeleteEmail(event.target.value)} required /></label><label>Password<input type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} required /></label><label>Type DELETE to confirm<input value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} required /></label><button className="danger-button" type="submit">Permanently delete account</button></form>}</>}</div>
            ) : (
              <>
                <div className="auth-tabs"><button className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')}>Sign in</button><button className={authMode === 'register' ? 'active' : ''} onClick={() => setAuthMode('register')}>Register</button><button className={authMode === 'confirm' ? 'active' : ''} onClick={() => setAuthMode('confirm')}>Confirm email</button><button className={authMode === 'guest' ? 'active' : ''} onClick={() => setAuthMode('guest')}>Judge guest</button></div>
                {authMode === 'guest' ? (
                  <div className="guest-access"><p>Use limited, non-admin judge access. Live usage is capped and monitored.</p><button className="primary" onClick={submitAuth}>Continue as hackathon judge</button></div>
                ) : (
                  <div className="auth-fields">{authMode === 'register' && <label>Name<input value={authName} onChange={(event) => setAuthName(event.target.value)} autoComplete="name" /></label>}<label>Email<input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} autoComplete="email" /></label>{authMode === 'confirm' ? <label>Confirmation code<input inputMode="numeric" autoComplete="one-time-code" value={authCode} onChange={(event) => setAuthCode(event.target.value)} /></label> : <label>Password<input type="password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} /></label>}<button className="primary" onClick={submitAuth}>{authMode === 'register' ? 'Create account' : authMode === 'confirm' ? 'Verify email' : 'Sign in'}</button></div>
                )}
                {authMessage && <p className={authMessageSuccess ? 'auth-success' : 'auth-error'} role={authMessageSuccess ? 'status' : 'alert'}>{authMessage}</p>}
              </>
            )}
            {authMessage && authUser && <p className={authMessageSuccess ? 'auth-success' : 'auth-error'} role={authMessageSuccess ? 'status' : 'alert'}>{authMessage}</p>}
            <div className="auth-policy-links"><a href="/privacy.html">Privacy policy</a><a href="/account-deletion.html">Account deletion details</a></div>
          </div>
        </div>
      )}
    </div>
  )
}

function MarkdownMessage({ content }: { content: string }) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) { index++; continue }
    if (line.trimStart().startsWith('```')) {
      index++
      const code: string[] = []
      while (index < lines.length && !lines[index].trimStart().startsWith('```')) code.push(lines[index++])
      if (index < lines.length) index++
      blocks.push(<pre key={`code-${index}`}><code>{code.join('\n')}</code></pre>)
      continue
    }
    const listMatch = line.match(/^\s*(?:[-*]\s+|\d+[.)]\s+)/)
    if (listMatch) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const items: string[] = []
      while (index < lines.length) {
        const match = lines[index].match(/^\s*(?:[-*]\s+|\d+[.)]\s+)/)
        if (!match || /^\s*\d+[.)]\s+/.test(lines[index]) !== ordered) break
        items.push(lines[index].slice(match[0].length))
        index++
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={`list-${index}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInlineMarkdown(item)}</li>)}</List>)
      continue
    }
    if (/^#{1,3}\s+/.test(line)) {
      const depth = line.match(/^#+/)?.[0].length ?? 2
      const heading = line.replace(/^#{1,3}\s+/, '')
      if (depth === 1) blocks.push(<h3 key={`heading-${index}`}>{renderInlineMarkdown(heading)}</h3>)
      else if (depth === 2) blocks.push(<h4 key={`heading-${index}`}>{renderInlineMarkdown(heading)}</h4>)
      else blocks.push(<h5 key={`heading-${index}`}>{renderInlineMarkdown(heading)}</h5>)
      index++
      continue
    }
    const paragraph: string[] = []
    while (index < lines.length && lines[index].trim() && !lines[index].trimStart().startsWith('```') &&
      !/^\s*(?:[-*]\s+|\d+[.)]\s+)/.test(lines[index]) && !/^#{1,3}\s+/.test(lines[index])) {
      paragraph.push(lines[index++])
    }
    blocks.push(<p key={`paragraph-${index}`}>{paragraph.map((part, partIndex) => <span key={partIndex}>{partIndex > 0 && <br />}{renderInlineMarkdown(part)}</span>)}</p>)
  }
  return <div className="markdown-content">{blocks}</div>
}

function renderInlineMarkdown(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>
    if (part.startsWith('*') && part.endsWith('*')) return <em key={index}>{part.slice(1, -1)}</em>
    return part
  })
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
    return Number(value.toPrecision(15)).toLocaleString('en-US', { maximumFractionDigits: 12 })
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
    if (label === 'CE') { changeExpression(clearCurrentEntry(expression)); return }
    if (label === 'DEL') { changeExpression(expression.slice(0, -1)); return }
    if (label === '±') {
      changeExpression(toggleCurrentSign(expression))
      return
    }
    if (label === '=') { evaluate(); return }
    if (label === 'MC') { setMemory(null); return }
    if (label === 'MR') { if (memory !== null) changeExpression(String(memory)); return }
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
    const functionName = scientific[label]
    if (functionName?.endsWith('(')) {
      if (!expression || /[+\-−×÷*/^(]$/.test(expression)) append(functionName)
      else changeExpression(`${functionName}${expression})`)
      return
    }
    append(functionName ?? label)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.activeElement?.getAttribute('aria-label') === 'EXPRESSION') return
      const keyActions: Record<string, string> = {
        Enter: '=', '=': '=', Escape: 'AC', Backspace: 'DEL',
        '*': '×', '/': '÷', '-': '−',
      }
      const action = keyActions[event.key] ?? event.key
      if (/^[0-9.+()%^!]$/.test(action) || ['=', 'AC', 'DEL', '×', '÷', '−'].includes(action)) {
        event.preventDefault()
        buttonAction(action)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const mainKeys = ['AC', 'DEL', '±', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '%', '0', '.', '=']
  const memoryKeys = ['MC', 'MR', 'M+', 'M-', 'MS']
  const scientificGroups = [
    { title: 'Powers and functions', keys: ['√', '∛', 'x²', 'x³', '^', '1/x', '|x|', 'log', 'ln', 'exp'] },
    { title: 'Trigonometry', keys: ['sin', 'cos', 'tan', 'asin', 'acos', 'atan'] },
    { title: 'Constants and notation', keys: ['π', 'e', '(', ')', '!'] },
  ]

  return (
    <section><PageHeading eyebrow="TOOLS" title="Engineering Scientific Calculator" subtitle="Safe expression evaluation with independent numerical safeguards." />
      <div className="grid scientific-grid">
        <div className="panel calculator-workspace">
          <div className="calculator-display">
            <div className="calculator-toolbar"><button onClick={() => { setAngleMode(angleMode === 'RAD' ? 'DEG' : 'RAD'); setResult(null); setError('') }}>{angleMode}</button><button onClick={() => buttonAction('copy')} disabled={!result}>Copy result</button></div>
            <input aria-label="EXPRESSION" value={expression} onChange={(event) => changeExpression(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') evaluate() }} spellCheck={false} />
            {error ? <strong className="calculator-error" role="alert">{error}</strong> : <strong>{result ?? '—'}</strong>}
          </div>
          <div className="calculator-main-keypad" role="group" aria-label="Main calculator keypad">{mainKeys.map((key) => <button key={key} className={key === '=' ? 'equals-key' : ['÷', '×', '−', '+'].includes(key) ? 'operator-key' : ''} aria-label={key} onClick={() => buttonAction(key)}>{key}</button>)}</div>
          <section className="scientific-panel" aria-label="Scientific functions and memory">
            <div className="scientific-heading"><h2>Scientific functions</h2><button className="clear-entry" onClick={() => buttonAction('CE')}>CE · Clear entry</button></div>
            <div className="memory-controls" role="group" aria-label="Memory controls">{memoryKeys.map((key) => <button key={key} onClick={() => buttonAction(key)}>{key}</button>)}</div>
            {scientificGroups.map((group) => <div className="scientific-group" key={group.title}><h3>{group.title}</h3><div>{group.keys.map((key) => <button key={key} onClick={() => buttonAction(key)}>{key}</button>)}</div></div>)}
          </section>
        </div>
        <div className="panel history-panel"><SectionTitle title="Calculation history" /><div className="history-actions"><button onClick={() => setHistory([])}>Clear history</button>{memory !== null && <span>Memory: {formatResult(memory)}</span>}</div><div className="history-list">{history.length === 0 ? <p>No calculations yet</p> : history.map((item, index) => <button key={`${item.expression}-${index}`} onClick={() => changeExpression(item.expression)}><span>{item.expression}</span><b>{item.result}</b></button>)}</div></div>
      </div>
    </section>
  )
}

function clearCurrentEntry(expression: string) {
  const numericEntry = expression.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i)
  if (numericEntry) return expression.slice(0, -numericEntry[0].length)
  if (expression.endsWith(')')) {
    let depth = 0
    for (let index = expression.length - 1; index >= 0; index--) {
      if (expression[index] === ')') depth++
      if (expression[index] === '(' && --depth === 0) {
        const functionStart = expression.slice(0, index).match(/[a-z]+$/i)?.index ?? index
        return expression.slice(0, functionStart)
      }
    }
  }
  return expression
}

function toggleCurrentSign(expression: string) {
  if (!expression) return '-'
  if (expression.endsWith(')')) {
    return expression.startsWith('-(') && expression.endsWith(')') ? expression.slice(2, -1) : `-(${expression})`
  }
  const numericEntry = expression.match(/-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i)
  if (!numericEntry) return `-${expression}`
  const entry = numericEntry[0]
  return expression.slice(0, -entry.length) + (entry.startsWith('-') ? entry.slice(1) : `-${entry}`)
}

function PageHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) { return <div className="page-heading"><div><small>{eyebrow}</small><h1>{title}</h1><p>{subtitle}</p></div></div> }
function SectionTitle({ title }: { title: string }) { return <div className="section-title"><h2>{title}</h2><button aria-label="More options">•••</button></div> }

function Dashboard({ setActive }: { setActive: (section: Section) => void }) {
  return <section><PageHeading eyebrow="COMMAND CENTER" title="Engineering Dashboard" subtitle="Illustrative demo workspace. Project statistics and recent activities are sample data, not measured production results." /><div className="metric-grid"><Metric label="Active Projects" value="12" detail="+2 this month" /><Metric label="Calculations" value="248" detail="This quarter" /><Metric label="Verified Results" value="94.8%" detail="+3.2% accuracy" /><Metric label="Open Reviews" value="7" detail="3 priority" /></div><div className="grid dashboard-grid"><div className="panel project-table"><SectionTitle title="Active projects" /><table><thead><tr><th>Project</th><th>Progress</th><th>Due</th><th>Status</th></tr></thead><tbody>{projects.map((project) => <tr key={project.name}><td><b>{project.name}</b><small>{project.tag}</small></td><td><div className="progress"><span style={{ width: `${project.progress}%` }}></span></div><b>{project.progress}%</b></td><td>{project.due}</td><td><span className="tag">{project.status}</span></td></tr>)}</tbody></table></div><div className="panel activity"><SectionTitle title="Recent activity" /><Activity text="Beam deflection calculated" meta="Structural Lab · 12 min ago" /><Activity text="Unit set verified" meta="Unit Validator · 38 min ago" /><Activity text="Technical report drafted" meta="Reports · 1 hr ago" /></div></div><div className="quick-actions"><button onClick={() => setActive('AI Assistant')}>Ask Engineering AI <span>→</span></button><button onClick={() => setActive('Calculator')}>Open Calculator <span>→</span></button><button onClick={() => setActive('Reports')}>Generate Report <span>→</span></button></div></section>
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

function Projects() { return <section><PageHeading eyebrow="PORTFOLIO" title="Project Management" subtitle="Illustrative engineering project examples. Progress and deadlines are demonstration data." /><div className="grid project-cards">{projects.map((project) => <div className="panel project-card" key={project.name}><div><span className="tag">{project.tag}</span><b>{project.status}</b></div><h2>{project.name}</h2><div className="progress"><span style={{ width: `${project.progress}%` }}></span></div><footer><span>{project.progress}% complete</span><span>Due {project.due}</span></footer></div>)}</div></section> }

function Amplify() {
  const [health, setHealth] = useState<{
    status?: string
    managedSecurity?: boolean
    aiEnabled?: boolean
    aiMode?: string
  } | null>(null)

  const [checked, setChecked] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    const refresh = async () => {
      try {
        const response = await fetch('/api/health', {
          cache: 'no-store',
          signal: controller.signal
        })

        if (!response.ok) throw new Error('Unavailable')

        const data = await response.json()

        if (!controller.signal.aborted) {
          setHealth(data)
        }
      } catch {
        if (!controller.signal.aborted) {
          setHealth(null)
        }
      } finally {
        if (!controller.signal.aborted) {
          setChecked(true)
        }
      }
    }

    void refresh()
    const timer = window.setInterval(refresh, 30000)

    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [])

  const ready = health?.status === 'ok'
  const managed = ready && health?.managedSecurity === true
  const online = managed && health?.aiEnabled === true

  return (
    <section>
      <PageHeading
        eyebrow="CLOUD INTEGRATION"
        title="AWS Amplify"
        subtitle="Runtime status reported by the application backend."
      />

      <div className="grid two">
        <div className="panel amplify-status">
          <div className="aws-mark">AWS</div>

          <div>
            <small>AWS AMPLIFY GEN 3</small>
            <h2>
              {!checked
                ? 'Checking backend'
                : ready
                  ? 'Backend available'
                  : 'Backend unavailable'}
            </h2>

            <p>Region: eu-north-1</p>
            <p>Provider: Amazon Bedrock GPT-OSS 20B</p>

            <p className="medex-runtime-status" role="status">
              {!checked
                ? 'Checking AI status...'
                : online
                  ? 'Bedrock enabled - subject to quota'
                  : 'Live AI unavailable or disabled'}
            </p>

            <p>Health status is not an inference test.</p>
          </div>
        </div>

        <div className="panel">
          <SectionTitle title="Runtime safeguards" />

          <div className="deployment-checks">
            <span>
              Managed security: {managed ? 'Available' : 'Not verified'}
            </span>
            <span>Guest quota: 3 requests per UTC day</span>
            <span>Guest quota may be shared</span>
            <span>Registered user limit: 10 per UTC day</span>
            <span>Global limit: 100 requests per UTC day</span>
            <span>Maximum output: 512 tokens</span>
            <span>Offline engineering tools remain available</span>
          </div>
        </div>
      </div>
    </section>
  )
}

export default App
