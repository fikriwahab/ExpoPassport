import { useEffect, useRef } from 'react'
import { ArrowUpRight, Asterisk, X } from 'lucide-react'

export const zones = ['Showcase', 'Workshop', 'Demo']
export const floorSlots = [1, 2, 3, 4, 5, 6]
export const boothNo = slot => 'B' + String(slot).padStart(2, '0')
export const eventUrl = (event, stamp) => new URL(
  '/event/' + event.slug + (stamp ? '/scan/' + stamp : ''),
  window.location.origin,
).href
export const number = (value = 0) => new Intl.NumberFormat('en-GB').format(value)
export const zoneClass = zone => zone.toLowerCase()
export const dateLabel = date => new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long', timeZone: 'Asia/Jakarta',
}).format(new Date(date + 'T12:00:00+07:00'))
export const localToday = () => new Date(Date.now() + 25_200_000).toISOString().slice(0, 10)
export const timeLabel = time => new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
}).format(time).replace('.', ':')

export async function api(path, options) {
  const response = await fetch('/api' + path, { credentials: 'same-origin', ...options })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'The request could not be completed.')
  return result
}

export const send = (path, body = {}, method = 'POST') => api(path, {
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

export function Brand() {
  return <div className="brand"><span className="brand-mark"><Asterisk aria-hidden="true" /></span><span>Expo <span className="brand-passport">Passport</span></span></div>
}

export function Status({ open }) {
  return <span className={'status ' + (open ? 'active' : '')}><i />{open ? 'Check-in open' : 'Check-in closed'}</span>
}

export function Modal({ title, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} className="dialog" onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="dialog-title"><h2>{title}</h2><button className="icon-button" type="button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
    {children}
  </dialog>
}

export function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export function Notice({ message, error = false }) {
  return message ? <p className={'notice ' + (error ? 'notice-error' : '')} role={error ? 'alert' : 'status'}>{message}</p> : null
}

export function PublicLink({ event, className = 'button' }) {
  return <a className={className} href={eventUrl(event)} target="_blank" rel="noreferrer">Open passport <ArrowUpRight size={16} /></a>
}
