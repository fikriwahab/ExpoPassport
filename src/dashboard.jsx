import { campusEvents } from './campus-events'
import { useEffect, useState } from 'react'
import {
  ArrowRight, CalendarDays, ChartNoAxesCombined, ChevronDown, Copy, Download, Grid2X2,
  LogOut, Map, MapPin, Plus, QrCode, ReceiptText, Ticket,
} from 'lucide-react'
import QRCode from 'qrcode'
import { FloorPanel, Funnel, Heatmap, Routes, Summary } from './analytics'
import { api, boothNo, Brand, dateLabel, eventUrl, Field, floorSlots, localToday, Modal, Notice, number, PublicLink, send, Status, timeLabel, zoneClass, zones } from './ui'

const navItems = [
  ['floor', 'Live floor', Map],
  ['activity', 'Activity', ChartNoAxesCombined],
  ['booths', 'Booths & QR', Grid2X2],
  ['reports', 'Reports', ReceiptText],
]
const formData = event => Object.fromEntries(new FormData(event.currentTarget))

function Auth({ demo, onLogin }) {
  const [registration, setRegistration] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function authenticate(mode, values) {
    setBusy(true)
    setError('')
    try {
      onLogin((await send('/session/' + mode, values)).organizer)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <main className="auth-shell">
    <div className="auth-panel">
      <Brand />
      <h1>{registration ? 'Create workspace' : 'Organizer workspace'}</h1>
      <form onSubmit={event => { event.preventDefault(); authenticate(registration ? 'register' : 'login', formData(event)) }}>
        {registration && <>
          <Field label="Name"><input name="name" required maxLength={60} autoComplete="name" /></Field>
          <Field label="Organization"><input name="organization" required maxLength={70} autoComplete="organization" /></Field>
        </>}
        <Field label="Email"><input name="email" required type="email" maxLength={160} autoComplete="email" /></Field>
        <Field label="Password"><input name="password" required type="password" minLength={registration ? 10 : undefined} maxLength={120} autoComplete={registration ? 'new-password' : 'current-password'} /></Field>
        <Notice error message={error} />
        <button className="button primary" disabled={busy}>{registration ? 'Create workspace' : 'Sign in'} <ArrowRight size={16} /></button>
      </form>
      <button className="text-button" disabled={busy} onClick={() => { setRegistration(!registration); setError('') }}>{registration ? 'Already have an account? Sign in' : 'Create a workspace'}</button>
      {demo && <div className="demo-choices"><button className="button" disabled={busy} onClick={() => authenticate('demo', { slot: 1 })}>Explore the jazz festival demo</button><button className="button" disabled={busy} onClick={() => authenticate('demo', { slot: 2 })}>Explore the open house demo</button></div>}
    </div>
  </main>
}

function NewEvent({ onClose, onSubmit }) {
  return <Editor title="Create event" action="Create event" onClose={onClose} onSubmit={onSubmit}>
    <Field label="Event name"><input name="name" required maxLength={75} placeholder="Campus Arts Weekend" /></Field>
    <Field label="Location"><input name="venue" required maxLength={85} placeholder="Balairung UI, Depok" /></Field>
    <Field label="Event date"><input name="event_date" type="date" defaultValue={localToday()} required /></Field>
  </Editor>
}

function NewBooth({ booths, onClose, onSubmit }) {
  const occupied = new Set(booths.map(item => item.slot))
  const firstAvailable = floorSlots.find(slot => !occupied.has(slot)) ?? ''
  return <Editor title="Add booth" action="Add booth" onClose={onClose} onSubmit={form => onSubmit({ ...form, slot: Number(form.slot) })}>
    <Field label="Booth name"><input name="name" required maxLength={45} placeholder="Print Studio" /></Field>
    <div className="field-row">
      <Field label="Zone"><select name="zone" required>{zones.map(zone => <option value={zone} key={zone}>{zone}</option>)}</select></Field>
      <Field label="Floor slot"><select name="slot" required defaultValue={firstAvailable}>
        {floorSlots.map(slot => <option value={slot} key={slot} disabled={occupied.has(slot)}>
          {boothNo(slot)}{occupied.has(slot) ? ' · Occupied' : ''}
        </option>)}
      </select></Field>
    </div>
    <Field label="Description"><textarea name="detail" maxLength={200} rows={3} /></Field>
  </Editor>
}

function Editor({ title, action, onClose, onSubmit, children }) {
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    const values = formData(event)
    setWaiting(true)
    setError('')
    try {
      await onSubmit(values)
      onClose()
    } catch (err) {
      setError(err.message)
      setWaiting(false)
    }
  }
  return <Modal title={title} onClose={onClose}>
    <form onSubmit={submit}>{children}<Notice error message={error} /><button type="submit" className="button primary" disabled={waiting}>{waiting ? 'Saving…' : action}<ArrowRight size={16} /></button></form>
  </Modal>
}

function QrDialog({ href, title, detail, downloadName, onClose }) {
  const [image, setImage] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let mounted = true
    setImage('')
    setNotice('')
    QRCode.toDataURL(href, { width: 600, margin: 3, errorCorrectionLevel: 'M' })
      .then(value => { if (mounted) setImage(value) })
      .catch(() => { if (mounted) setNotice('Could not generate the QR. Use the link below.') })
    return () => { mounted = false }
  }, [href])
  async function copy() {
    try {
      await navigator.clipboard.writeText(href)
      setNotice('Link copied.')
    } catch {
      setNotice('Copy the link from the field above.')
    }
  }
  return <Modal title={title} onClose={onClose}>
    <div className="qr-card"><span>{detail}</span>{image && <img src={image} width={240} height={240} alt={'QR ' + title} />}</div>
    <Field label="Public link"><input readOnly value={href} onFocus={e => e.target.select()} /></Field>
    <div className="action-row">
      <button className="button" onClick={copy}><Copy size={15} />Copy link</button>
      {image && <a className="button primary" href={image} download={downloadName}><Download size={15} />Download QR</a>}
    </div>
    <Notice message={notice} />
  </Modal>
}

function Booths({ event, booths, selected, onSelect, setModal }) {
  return <section className="panel detail-panel">
    <div className="panel-head"><div><h2>Booths & QR</h2><p>{booths.length} of 6 floor slots used</p></div>
      <button className="button primary" disabled={booths.length >= 6} onClick={() => setModal('booth')}><Plus size={16} />Add booth</button></div>
    <div className="booth-list">
      {booths.map(booth => <article className="booth-list-row" key={booth.id}>
        <button type="button" className="booth-list-select" aria-pressed={selected === booth.id} onClick={() => onSelect(booth.id)}>
          <span className={'booth-pill ' + zoneClass(booth.zone)}>{boothNo(booth.slot)}</span>
          <span className="booth-list-copy"><strong>{booth.name}</strong><small>{booth.zone}{booth.detail && ' · ' + booth.detail}</small></span>
        </button>
        <button className="button" onClick={() => setModal({
          title: booth.name, detail: event.name + ' · ' + boothNo(booth.slot),
          href: eventUrl(event, booth.stamp_token),
          downloadName: 'expo-passport-booth-' + boothNo(booth.slot).toLowerCase() + '-qr.png',
        })}><QrCode size={16} />View QR</button>
      </article>)}
      {!booths.length && <p className="empty-copy">Add your first booth to generate a QR.</p>}
    </div>
  </section>
}

function Reports({ event, data, reload }) {
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  async function redeem(e) {
    e.preventDefault()
    setBusy(true)
    setNotice(null)
    try {
      const result = await send('/events/' + event.id + '/redeem', { code })
      setNotice({ message: result.redeemed ? 'Reward redeemed.' : 'This reward has already been redeemed.' })
      setCode('')
      reload()
    } catch (err) {
      setNotice({ message: err.message, error: true })
    } finally {
      setBusy(false)
    }
  }
  return <>
    <section className="panel detail-panel">
      <div className="panel-head"><div><h2>Booth report</h2><p>Unique visitors across the event</p></div>
        <a className="button primary" href={'/api/events/' + event.id + '/report.csv'} download><Download size={16} />Export CSV</a></div>
      <div className="report-scroll"><table className="report-table"><thead><tr><th>Position</th><th>Booth</th><th>Zone</th><th>Last check-in</th><th>Unique visitors</th></tr></thead>
        <tbody>{data.booths.map(booth => <tr key={booth.id}>
          <td className="mono">{boothNo(booth.slot)}</td><td>{booth.name}</td><td>{booth.zone}</td>
          <td className="mono">{booth.latest ? dateLabel(new Date(booth.latest + 25_200_000).toISOString().slice(0, 10)) + ' · ' + timeLabel(booth.latest) : '—'}</td>
          <td><span className="board-number">{String(booth.total).padStart(2, '0').split('').map((digit, index) => <span key={index}>{digit}</span>)}</span></td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <section className="panel detail-panel reward-panel">
      <h2>Redeem reward</h2><p>Enter the code from a visitor’s completed passport.</p>
      <form onSubmit={redeem}><Field label="Reward code"><input required minLength={10} maxLength={10} value={code} onChange={e => setCode(e.target.value.toUpperCase())} /></Field>
        <button className="button primary" disabled={busy}>Redeem</button></form>
      <Notice {...notice} />
    </section>
  </>
}

function EventDashboard({ event, page, setPage, setModal, refresh, onStatus }) {
  const feature = campusEvents[event.profile]
  const [date, setDate] = useState(event.event_date)
  const [interval, setInterval] = useState(60)
  const [selected, setSelected] = useState(null)
  const [pulse, setPulse] = useState(0)
  const [data, setData] = useState(null)
  const [booths, setBooths] = useState([])
  const [error, setError] = useState('')
  const [statusBusy, setStatusBusy] = useState(false)
  const selectedBooth = selected ?? data?.booths[0]?.id ?? booths[0]?.id
  function reload() { setPulse(value => value + 1) }

  useEffect(() => {
    const cancel = new AbortController()
    async function load() {
      try {
        const result = await api('/events/' + event.id + '/analytics?date=' + date + '&interval=' + interval, { signal: cancel.signal })
        if (!cancel.signal.aborted) { setData(result); setError('') }
      } catch (err) {
        if (!cancel.signal.aborted) setError(err.message)
      }
    }
    load()
    const timer = window.setInterval(load, 6000)
    return () => { cancel.abort(); window.clearInterval(timer) }
  }, [event.id, date, interval, pulse, refresh])
  useEffect(() => {
    const cancel = new AbortController()
    api('/events/' + event.id + '/booths', { signal: cancel.signal })
      .then(result => { if (!cancel.signal.aborted) setBooths(result.booths) })
      .catch(err => { if (!cancel.signal.aborted) setError(err.message) })
    return () => cancel.abort()
  }, [event.id, refresh])
  async function changeStatus() {
    setStatusBusy(true)
    try {
      const result = await send('/events/' + event.id, { open: !event.open }, 'PATCH')
      onStatus(result.event)
    } catch (err) {
      setError(err.message)
    } finally {
      setStatusBusy(false)
    }
  }

  return <>
    <header className={'event-heading' + (feature ? ' campus-feature' : '')}>
      <div className="event-copy">
        <div className="event-label">{feature ? <span>{feature.kind} / {feature.edition}</span> : <Status open={event.open} />}</div>
        <h1>{event.name}</h1>
        <div className="event-meta"><span><CalendarDays size={15} />{feature?.dateRange ?? dateLabel(event.event_date)}</span><span><MapPin size={15} />{event.venue}</span></div>
      <div className="event-actions"><PublicLink event={event} /><button className="button primary" onClick={() => setModal({
        title: 'Event entry QR', detail: event.name, href: eventUrl(event), downloadName: 'expo-passport-event-qr.png',
      })}><QrCode size={17} />Event QR</button></div>
      </div>
      {feature && <figure className="venue-photo"><img src={feature.image} alt={feature.alt} /><figcaption><a href={feature.source} target="_blank" rel="noreferrer">Photo · {feature.credit} ↗</a></figcaption></figure>}
    </header>
    {feature && <div className="demo-context"><Status open={event.open} /><span>Sample booth map and visitor activity</span></div>}
    <nav className="workspace-nav" aria-label="Manage event">
      {navItems.map(([id, title, Icon]) => <button className="nav-action" key={id} aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}><Icon size={17} />{title}</button>)}
    </nav>
    <Notice error message={error} />
    {page === 'floor' && data && <>
      <Summary data={data} />
      <FloorPanel data={data} selected={selectedBooth} onSelect={setSelected} onManage={() => setPage('booths')} />
    </>}
    {page === 'activity' && data && <>
      <Summary data={data} />
      <Heatmap data={data} selected={selected ?? data.booths[0]?.id} onSelect={setSelected} interval={data.interval} date={data.date} setInterval={setInterval} setDate={setDate} />
      <div className="secondary-grid"><Funnel data={data} /><Routes data={data} /></div>
    </>}
    {page !== 'booths' && !data && !error && <p className="empty-copy" role="status">Loading event data…</p>}
    {page === 'booths' && <>
      <Booths event={event} booths={booths} selected={selectedBooth} onSelect={setSelected} setModal={setModal} />
      <section className="panel detail-panel event-controls">
        <div><h2>Check-in settings</h2><p>Control whether visitors can open new passports and earn stamps.</p></div>
        <button className="button" onClick={changeStatus} disabled={statusBusy}>{event.open ? 'Close check-in' : 'Open check-in'}</button>
      </section>
    </>}
    {page === 'reports' && data && <Reports event={event} data={data} reload={reload} />}
  </>
}

const demoDestinations = [
  { slot: 1, profile: 'jgtc49', title: 'Jazz Goes to Campus' },
  { slot: 2, profile: 'uiod25', title: 'UI Open Days' },
]

function Workspace({ organizer, onLogout, onSwitchDemo }) {
  const [events, setEvents] = useState([])
  const [active, setActive] = useState(null)
  const [page, setPage] = useState('floor')
  const [modal, setModal] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [booths, setBooths] = useState([])
  const [loading, setLoading] = useState(true)
  const [eventsError, setEventsError] = useState('')
  const [eventsAttempt, setEventsAttempt] = useState(0)
  const [switching, setSwitching] = useState(false)
  const [error, setError] = useState('')
  const event = events.find(item => item.id === active) ?? events[0]
  const close = () => setModal('')
  const otherDemo = onSwitchDemo && demoDestinations.find(destination =>
    !events.some(item => item.profile === destination.profile))

  async function selectEvent(value) {
    if (value === 'other-demo' && otherDemo) {
      setSwitching(true)
      try {
        const result = await send('/session/demo', { slot: otherDemo.slot })
        onSwitchDemo(result.organizer)
      } catch (err) {
        setError(err.message)
        setSwitching(false)
      }
      return
    }
    setActive(Number(value))
    setPage('floor')
  }

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setEventsError('')
    api('/events', { signal: controller.signal })
      .then(result => setEvents(result.events))
      .catch(err => {
        if (!controller.signal.aborted) setEventsError(err.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [organizer.id, eventsAttempt])
  async function openModal(value) {
    if (value === 'booth') {
      try {
        setBooths((await api('/events/' + event.id + '/booths')).booths)
      } catch (err) {
        setError(err.message)
        return
      }
    }
    setModal(value)
  }
  async function createEvent(values) {
    const created = (await send('/events', values)).event
    setEvents(items => [created, ...items])
    setActive(created.id)
    setPage('booths')
  }
  async function createBooth(values) {
    await send('/events/' + event.id + '/booths', values)
    setRefresh(value => value + 1)
  }
  async function logout() {
    try {
      await send('/session/logout')
      onLogout()
    } catch (err) {
      setError(err.message)
    }
  }
  return <div className="admin-shell">
    <header className="workspace-header">
      <div className="workspace-bar">
        <Brand />
        <details className="account-menu">
          <summary aria-label={'Workspace menu for ' + organizer.organization}>
            <span className="team-symbol">{organizer.organization.trim().slice(0, 2).toUpperCase()}</span>
            <span className="account-name">{organizer.organization}</span><ChevronDown size={15} />
          </summary>
          <div className="account-options">
            <strong>{organizer.organization}</strong>
            <small>{organizer.is_demo ? 'Demo workspace' : organizer.name}</small>
            <button type="button" className="text-button sign-out" onClick={logout}><LogOut size={16} />Sign out</button>
          </div>
        </details>
      </div>
    </header>
    <main className="dashboard">
      <Notice error message={error} />
      {event && <>
        <div className="event-toolbar">
          <label className="event-switch"><Ticket size={16} /><select aria-label="Select event" value={event.id} disabled={switching} onChange={e => selectEvent(e.target.value)}>
            <optgroup label={organizer.organization}>{events.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</optgroup>
            {otherDemo && <optgroup label="Switch demo workspace"><option value="other-demo">{otherDemo.title}</option></optgroup>}
          </select><ChevronDown size={15} /></label>
          <button className="button toolbar-new" onClick={() => setModal('event')}><Plus size={16} />New event</button>
        </div>
        <EventDashboard key={event.id} event={event} page={page} setPage={setPage} setModal={openModal} refresh={refresh}
          onStatus={updated => setEvents(items => items.map(item => item.id === updated.id ? { ...item, ...updated } : item))} />
      </>}
      {!event && <div className="empty-event">{loading ? <p role="status">Loading events…</p> : eventsError ? <>
        <CalendarDays size={32} /><h1>Could not load events</h1><p role="alert">{eventsError}</p>
        <button className="button primary" onClick={() => setEventsAttempt(value => value + 1)}>Retry</button>
      </> : <>
        <CalendarDays size={32} /><h1>Create your first event</h1><p>Create an event to share visitor passports and booth QR codes.</p>
        <button className="button primary" onClick={() => setModal('event')}><Plus size={17} />Create event</button>
      </>}</div>}
    </main>
    {modal === 'event' && <NewEvent onClose={close} onSubmit={createEvent} />}
    {modal === 'booth' && <NewBooth booths={booths} onClose={close} onSubmit={createBooth} />}
    {modal?.href && <QrDialog title={modal.title} detail={modal.detail} href={modal.href} downloadName={modal.downloadName} onClose={close} />}
  </div>
}

export default function Dashboard() {
  const [session, setSession] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const result = await api('/session')
        if (result.demo && !result.organizer && !sessionStorage.getItem('expo_logged_out')) {
          result.organizer = (await send('/session/demo')).organizer
        }
        if (live) setSession(result)
      } catch (err) {
        if (live) setError(err.message)
      }
    }
    load()
    return () => { live = false }
  }, [])
  if (!session) return <div className="loading-app"><Brand />{error ? <Notice error message={error} /> : <p role="status">Loading workspace…</p>}</div>
  const setOrganizer = organizer => {
    if (!organizer) sessionStorage.setItem('expo_logged_out', '1')
    setSession({ ...session, organizer })
  }
  return session.organizer
    ? <Workspace key={session.organizer.id} organizer={session.organizer} onLogout={() => setOrganizer(null)}
        onSwitchDemo={session.demo && session.organizer.is_demo ? setOrganizer : undefined} />
    : <Auth demo={session.demo} onLogin={setOrganizer} />
}
