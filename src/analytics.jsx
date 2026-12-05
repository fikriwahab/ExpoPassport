import { useState } from 'react'
import { ArrowDownRight, ArrowRight, Check, ChevronRight, Clock3, Footprints, ScanLine, Stamp, UsersRound } from 'lucide-react'
import { boothNo, dateLabel, number, zoneClass, zones } from './ui'

export function Summary({ data }) {
  const metrics = [
    ['Passports issued', number(data.visitors), UsersRound],
    ['Active visitors', number(data.visited), Footprints],
    ['Booth check-ins', number(data.checkins), ScanLine],
    ['Missions completed', number(data.completed), Stamp],
  ]
  return <div className="metrics">
    {metrics.map(([label, value, Icon]) => <article className="metric" key={label}>
      <div className="metric-label"><Icon size={15} />{label}</div>
      <strong>{value}</strong>
    </article>)}
  </div>
}

export function Floor({ booths, selected, onSelect, passport = false, stamps = [] }) {
  const stamped = new Set(stamps.map(stamp => stamp.booth_id))
  const peak = Math.max(1, ...booths.map(booth => booth.total ?? 0))
  const boothAtSlot = new Map(booths.map(booth => [booth.slot, booth]))
  return <div className={'floor-scene ' + (passport ? 'floor-passport' : '')}>
    <div className="floor-plane">
      <div className="floor-heading"><span>↑ N</span></div>
      <div className="floor-slots">
        {[1, 2, 3, 4, 5, 6].map(slot => {
          const booth = boothAtSlot.get(slot)
          if (!booth) return <div className="floor-empty" key={slot}>{boothNo(slot)}</div>
          const hasStamp = stamped.has(booth.id)
          const caption = passport ? (hasStamp ? 'Stamped' : booth.zone) : number(booth.total) + ' check-ins'
          return <button
            className={'booth-tile ' + zoneClass(booth.zone) + (selected === booth.id ? ' selected' : '')}
            key={slot} onClick={() => onSelect(booth.id)} aria-pressed={selected === booth.id}
            aria-label={booth.name + ', ' + caption} style={{ '--traffic': (booth.total ?? 0) / peak }}
          >
            <span className="booth-code">{boothNo(slot)} {hasStamp && <Check size={13} />}</span>
            <strong>{booth.name}</strong>
            <span className="booth-count">{caption}</span>
          </button>
        })}
        <div className="floor-aisle">MAIN AISLE</div>
      </div>
      <div className="floor-entry"><ArrowDownRight size={12} /> ENTRANCE</div>
    </div>
  </div>
}

export function FloorPanel({ data, selected, onSelect, onManage }) {
  return <section className="floor-overview" aria-labelledby="floor-title">
    <div className="floor-main">
      <header className="floor-title"><h2 id="floor-title">Floor plan</h2><div className="map-legend">
        {zones.map(zone => <span key={zone}><i className={zoneClass(zone)} />{zone}</span>)}
      </div></header>
      <Floor booths={data.booths} selected={selected} onSelect={onSelect} />
    </div>
    <div className="floor-directory">
      <h2>Booth activity</h2>
      <div className="directory-column-labels"><span>Booth</span><span>Unique visitors</span></div>
      <ul className="directory">
        {data.booths.map(booth => <li key={booth.id}>
          <button className="directory-option" aria-pressed={booth.id === selected} onClick={() => onSelect(booth.id)}>
            <span className={'booth-pill ' + zoneClass(booth.zone)}>{boothNo(booth.slot)}</span>
            <span className="directory-name"><strong>{booth.name}</strong><small>{booth.zone}</small></span>
            <span className="directory-count mono">{number(booth.total)}</span>
          </button>
        </li>)}
      </ul>
      {!data.booths.length && <p className="empty-copy">Add a booth to place it on the floor plan.</p>}
      <button className="directory-link" onClick={onManage}>{data.booths.length ? 'Manage booths and QR codes' : 'Add a booth'}<ChevronRight size={15} /></button>
    </div>
  </section>
}

function ContributionCalendar({ data, date, setDate }) {
  const dayMs = 86_400_000
  const days = 13 * 7
  const end = Date.parse(date + 'T00:00:00Z')
  const endDay = (new Date(end).getUTCDay() + 6) % 7
  const first = end - (days - 7 + endDay) * dayMs
  const dates = Array.from({ length: days }, (_, i) => new Date(first + i * dayMs).toISOString().slice(0, 10))
  const max = Math.max(1, ...dates.map(day => data.calendar[day] ?? 0))
  const months = dates.filter((_, index) => index % 7 === 0).map(day => {
    return new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(day))
  })
  return <div className="calendar-scroll">
    <div className="contribution-calendar">
      <div className="calendar-months">{months.map((month, index) => index === 0 || month !== months[index - 1]
        ? <span key={index} style={{ gridColumn: index + 1 }}>{month}</span> : null)}</div>
      <div className="calendar-weekdays"><span>Mon</span><span>Wed</span><span>Fri</span></div>
      <div className="calendar-days">
        {dates.map(day => {
          const total = data.calendar[day] ?? 0
          const level = total ? Math.ceil(total / max * 4) : 0
          const title = dateLabel(day) + ' · ' + number(total) + (total === 1 ? ' check-in' : ' check-ins')
          return <button key={day} className={'calendar-cell heat-' + level} title={title}
            aria-label={title} aria-pressed={day === date} onClick={() => setDate(day)} />
        })}
      </div>
    </div>
  </div>
}

export function Heatmap({ data, interval, setInterval, date, setDate, selected, onSelect }) {
  const [active, setActive] = useState(null)
  const [view, setView] = useState('calendar')
  const group = data.booths.find(booth => booth.id === active?.id)
  const focused = group && active.date === date && active.interval === interval
    ? { booth: group, time: data.slots[active.index], value: group.heat[active.index] }
    : null
  const max = Math.max(1, ...data.booths.flatMap(booth => booth.heat))
  function level(value) {
    return value ? Math.max(1, Math.ceil((value / max) * 4)) : 0
  }
  const onCell = (booth, index) => setActive({ id: booth.id, index, date, interval })
  return <section className="panel heat-panel">
    <header className="panel-head"><div><h2>Check-in activity</h2><p>Check-in patterns over time</p></div><div className="segments" aria-label="Activity view">
      <button aria-pressed={view === 'booth'} onClick={() => setView('booth')}>By booth</button>
      <button aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Calendar</button>
    </div></header>
    <div className="heat-date"><Clock3 size={14} /><span>{dateLabel(date)} · UTC+7</span>
      {view === 'booth' && <><div className="segments interval-toggle" aria-label="Time interval">
        {[60, 15].map(unit => <button key={unit} aria-pressed={interval === unit} onClick={() => setInterval(unit)}>{unit === 60 ? '1 hour' : '15 min'}</button>)}
      </div><input aria-label="Heatmap date" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} /></>}
    </div>
    {view === 'calendar' ? <ContributionCalendar data={data} date={date} setDate={day => { setDate(day); setView('booth') }} /> : data.booths.length ? <div className="heat-scroll">
      <table className="heat-grid" style={{ '--cell': interval === 15 ? '23px' : '27px' }}>
        <thead><tr><th scope="col">Booth</th>{data.slots.map((slot, index) => <th scope="col" key={slot} aria-label={slot}>{index % (interval === 15 ? 4 : 2) === 0 ? slot.slice(0, 2) : ''}</th>)}</tr></thead>
        <tbody>{data.booths.map(booth => <tr key={booth.id}>
          <th scope="row"><button className={booth.id === selected ? 'heat-row-chosen' : ''} onClick={() => onSelect(booth.id)}>{boothNo(booth.slot)}</button></th>
          {booth.heat.map((value, index) => <td key={index}>
            <button
              className={'heat-cell heat-' + level(value)}
              aria-label={booth.name + ', ' + data.slots[index] + ' UTC+7, ' + value + (value === 1 ? ' check-in' : ' check-ins')}
              title={booth.name + ' · ' + data.slots[index] + ' · ' + value + (value === 1 ? ' check-in' : ' check-ins')}
              onMouseEnter={() => onCell(booth, index)} onFocus={() => onCell(booth, index)}
              onClick={() => { onCell(booth, index); onSelect(booth.id) }}
            />
          </td>)}
        </tr>)}</tbody>
      </table>
    </div> : <p className="empty-copy">Add a booth to see its activity here.</p>}
    <div className="heat-legend"><span>Less</span>{[0, 1, 2, 3, 4].map(value => <i className={'heat-' + value} key={value} />)}<span>More</span></div>
    <div className="heat-inspector">{view === 'calendar' ? <span>Select a day to see its booth activity</span> : focused?.time ? <><strong>{focused.booth.name}</strong><span>{focused.time} UTC+7 · {number(focused.value)} {focused.value === 1 ? 'check-in' : 'check-ins'}</span></> : <span>Select a cell for its check-in count</span>}</div>
  </section>
}

export function Funnel({ data }) {
  const stages = [['Passports issued', data.visitors], ['First check-in', data.visited], ['Missions completed', data.completed], ['Rewards redeemed', data.redeems]]
  return <section className="panel">
    <header className="panel-head"><div><h2>Visitor funnel</h2><p>From passport issue to reward redemption</p></div></header>
    <div className="bars">{stages.map(([label, count], index) => {
      const percent = data.visitors ? Math.round(count / data.visitors * 100) : 0
      return <div className="bar-row" key={label}>
        <div><span>{label}</span><span className="mono">{number(count)} <small>· {percent}%</small></span></div>
        <div className="bar-track"><i style={{ width: percent + '%', opacity: 1 - index * 0.14 }} /></div>
      </div>
    })}</div>
  </section>
}

export function Routes({ data }) {
  const booths = new Map(data.booths.map(booth => [booth.id, booth]))
  const max = data.routes[0]?.total || 1
  return <section className="panel">
    <header className="panel-head"><div><h2>Top booth transitions</h2><p>Consecutive check-ins across booths</p></div></header>
    {data.routes.length ? <div className="bars routes">{data.routes.map(route => <div className="bar-row" key={route.from + ':' + route.to}>
      <div><span className="route-label">{booths.get(route.from).name} <ArrowRight size={13} /> {booths.get(route.to).name}</span>
        <span className="mono">{number(route.total)}</span></div>
      <div className="bar-track"><i style={{ width: route.total / max * 100 + '%' }} /></div>
    </div>)}</div> : <p className="empty-copy">Transitions appear once visitors check in at two or more booths.</p>}
  </section>
}
