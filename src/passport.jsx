import { campusEvents } from './campus-events'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Asterisk, CalendarDays, Check, ChevronRight, CircleDot, Compass, Gift, MapPin, RotateCcw, ScanLine, Ticket } from 'lucide-react'
import { Floor } from './analytics'
import { api, boothNo, Brand, dateLabel, Field, Notice, send, timeLabel, zoneClass, zones } from './ui'

const icons = { Showcase: Asterisk, Workshop: Compass, Demo: CircleDot }
const visitorPages = [['passport', 'Passport', Ticket], ['explore', 'Explore', Compass], ['rewards', 'Rewards', Gift]]

function StampBadge({ zone, slot, fresh }) {
  const Icon = icons[zone]
  return <span className={'stamp-badge ' + zoneClass(zone) + (fresh ? ' fresh-stamp' : '')} aria-label={'Stamp for ' + zone}>
    <small>{boothNo(slot)}</small><Icon size={24} strokeWidth={2.7} /><small>{zone}</small>
  </span>
}

function PassCard({ data, collected }) {
  const feature = campusEvents[data.event.profile]
  const [flip, setFlip] = useState(false)
  const ref = useRef(null)
  function move(event) {
    if (event.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = ref.current.getBoundingClientRect()
    ref.current.style.setProperty('--tilt-x', (0.5 - (event.clientY - rect.top) / rect.height) * 13 + 'deg')
    ref.current.style.setProperty('--tilt-y', ((event.clientX - rect.left) / rect.width - 0.5) * 16 + 'deg')
  }
  function reset() {
    ref.current.style.setProperty('--tilt-x', '0deg')
    ref.current.style.setProperty('--tilt-y', '0deg')
  }
  return <div className="pass-wrap">
    <div className="pass-perspective" ref={ref} onPointerMove={move} onPointerLeave={reset}>
      <div className={'pass-card ' + (flip ? 'pass-flipped' : '')}>
        <div className={'pass-face pass-front' + (feature ? ' festival-pass' : '')} aria-hidden={flip} style={feature ? { '--event-photo': 'url(' + feature.image + ')' } : undefined}>
          <div className="pass-copy">
            <p className="pass-micro"><Ticket size={14} /> {feature ? 'CAMPUS DEMO PASS' : 'VISITOR PASSPORT'}</p>
            <h1>{data.event.name}</h1>
            <p className="pass-meta"><span><CalendarDays size={14} />{feature?.dateRange ?? dateLabel(data.event.event_date)}</span><span><MapPin size={14} />{data.event.venue}</span></p>
          </div>
          <div className="pass-stub"><strong>{String(data.stamps.length).padStart(2, '0')}</strong><span>STAMPS</span><span className="pass-zone-total">{collected.size}/{zones.length} ZONES</span></div>
        </div>
        <div className="pass-face pass-back" aria-hidden={!flip}>
          <div className="pass-copy"><p className="pass-micro">PASSPORT HOLDER</p><h2>{data.visitor?.name ?? 'Visitor'}</h2><p>{data.completed ? 'Expo mission complete' : 'Collect one stamp from each zone.'}</p></div>
          <div className="pass-stub"><Asterisk size={42} /><span>{data.completed ? 'COMPLETE' : 'PASSPORT'}</span></div>
        </div>
      </div>
    </div>
    <div className="pass-footer">{feature && <a href={feature.source} target="_blank" rel="noreferrer">Event photo · {feature.credit} ↗</a>}<button className="flip-pass" aria-pressed={flip} onClick={() => setFlip(!flip)}><RotateCcw size={14} />Flip pass</button></div>
  </div>
}

export default function Passport({ slug, stamp }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState(null)
  const [selected, setSelected] = useState(null)
  const [page, setPage] = useState('passport')
  const initialized = useRef(false)

  async function collect() {
    const result = await send('/public/' + slug + '/scan', { stamp })
    setData(result)
    setPage('passport')
    setSelected(result.scanned.id)
    if (result.added) setFresh(result.scanned.id)
    setNotice(result.added ? 'Stamp for ' + result.scanned.name + ' collected!' : 'Stamp for ' + result.scanned.name + ' is already in your passport.')
    window.history.replaceState({}, '', '/event/' + slug)
  }

  useEffect(() => {
    if (initialized.current) return
    initialized.current = true
    async function load() {
      try {
        const response = await api('/public/' + slug)
        setData(response)
        if (response.visitor && stamp) await collect()
      } catch (err) {
        setError(err.message)
      }
    }
    load()
  }, [slug, stamp])
  async function join(e) {
    e.preventDefault()
    const name = new FormData(e.currentTarget).get('name')
    setBusy(true)
    setError('')
    try {
      setData(await send('/public/' + slug + '/join', { name }))
      if (stamp) await collect()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (!data) return <div className="loading-app"><Brand />{error ? <Notice error message={error} /> : <p role="status">Loading passport…</p>}</div>
  const byBooth = new Map(data.stamps.map(value => [value.booth_id, value]))
  const collected = new Set(data.booths.filter(booth => byBooth.has(booth.id)).map(booth => booth.zone))
  const activeBooth = data.booths.find(booth => booth.id === selected) ?? data.booths[0]
  return <div className="visitor-shell">
    <header className="visitor-top"><Brand /><span>{data.event.name}</span></header>
    <main className="visitor-main">
      <nav className="visitor-nav" aria-label="Visitor passport">
        {visitorPages.map(([id, title, Icon]) => <button type="button" key={id} aria-current={id === page ? 'page' : undefined} onClick={() => setPage(id)}><Icon aria-hidden="true" size={18} />{title}</button>)}
      </nav>
      <Notice error message={error} />
      {page === 'passport' && <>
        <PassCard data={data} collected={collected} />
        {notice && <div className="scan-ok" role="status"><Check size={18} />{notice}</div>}
      </>}
      {page === 'passport' && !data.visitor && <section className="paper-panel join-panel">
        <div className="paper-heading"><div><h2>Open your passport</h2><p>Use your phone camera to scan booth QR codes and collect stamps.</p></div><ScanLine size={22} /></div>
        {data.event.open ? <form className="join-form" onSubmit={join}>
          <Field label="Display name"><input name="name" autoComplete="nickname" maxLength={55} required /></Field>
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Opening…' : 'Open passport'}<ArrowRight size={17} /></button>
        </form> : <p>Check-in has closed for this event.</p>}
      </section>}
      {page === 'rewards' && <section className="paper-panel mission">
        <div className="paper-heading"><div><h1>Rewards</h1><p>Collect one stamp from each zone to unlock a reward.</p></div><Gift size={24} /></div>
        <div className="mission-zones">{zones.map(zone => <div className={'mission-zone ' + zoneClass(zone)} key={zone}><span>{zone}</span>
          {collected.has(zone) ? <Check size={17} aria-label="Completed" /> : <span aria-label="Incomplete" className="mission-dot" />}</div>)}</div>
        {data.reward && <div className="reward-code">
          <div><strong>{data.reward.redeemed ? 'Reward redeemed' : 'Show this code to an organizer'}</strong><p className="mono">{data.reward.code}</p></div><Gift size={24} />
        </div>}
        {data.event.open && !data.reward && <button className="button reward-explore" onClick={() => setPage(data.visitor ? 'explore' : 'passport')}>{data.visitor ? 'Find a booth' : 'Open your passport'}<ArrowRight size={16} /></button>}
      </section>}
      {page === 'explore' && <section className="paper-panel visitor-map">
        <div className="paper-heading"><div><h1>Explore the expo</h1><p>Select a booth on the map or in the directory.</p></div><MapPin size={24} /></div>
        <Floor booths={data.booths} selected={activeBooth?.id} onSelect={setSelected} passport stamps={data.stamps} />
        {activeBooth && <div className="public-booth-detail">
          <span className="mono">{boothNo(activeBooth.slot)} · {activeBooth.zone}</span><strong>{activeBooth.name}</strong>
          <p>{activeBooth.detail || (byBooth.has(activeBooth.id) ? 'Stamp collected.' : 'Scan the QR at this booth to collect a stamp.')}</p>
        </div>}
        <ul className="directory visitor-directory">
          {data.booths.map(booth => <li key={booth.id}>
            <button className="directory-option" aria-pressed={booth.id === activeBooth?.id} onClick={() => setSelected(booth.id)}>
              <span className={'booth-pill ' + zoneClass(booth.zone)}>{boothNo(booth.slot)}</span>
              <span className="directory-name"><strong>{booth.name}</strong><small>{booth.zone}</small></span>
              {byBooth.has(booth.id) ? <Check size={18} aria-label="Stamped" /> : <ChevronRight size={16} aria-hidden="true" />}
            </button>
          </li>)}
        </ul>
        {!data.booths.length && <p>Booths will appear here when the organizer adds them.</p>}
      </section>}
      {page === 'passport' && data.visitor && <section className="paper-panel">
        <div className="paper-heading"><div><h2>Stamp collection</h2><p>{data.stamps.length} of {data.booths.length} booths visited</p></div><button className="text-button view-map" onClick={() => setPage('explore')}>Explore booths <ArrowRight size={15} /></button></div>
        <div className="stamp-list">{data.booths.map(booth => <div className="stamp-space" key={booth.id}>
          {byBooth.has(booth.id) ? <StampBadge slot={booth.slot} zone={booth.zone} fresh={fresh === booth.id} /> : <span className="stamp-blank">{boothNo(booth.slot)}</span>}
          <strong>{booth.name}</strong><small>{byBooth.has(booth.id) ? timeLabel(byBooth.get(booth.id).scanned_at) + ' UTC+7' : 'Not visited'}</small>
        </div>)}</div>
      </section>}
    </main>
  </div>
}
