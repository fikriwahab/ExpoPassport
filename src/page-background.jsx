import { useEffect, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import MosaicShaderBackground from './mosaic-shader-background'

const motionPreference = 'expo-background-motion'
const motionQuery = '(prefers-reduced-motion: reduce)'

export default function PageBackground() {
  const [preference, setPreference] = useState(() => localStorage.getItem(motionPreference))
  const [reduceMotion, setReduceMotion] = useState(() => matchMedia(motionQuery).matches)
  const animate = preference === null ? !reduceMotion : preference === 'play'

  useEffect(() => {
    const query = matchMedia(motionQuery)
    const update = event => setReduceMotion(event.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  function toggleMotion() {
    const next = animate ? 'pause' : 'play'
    setPreference(next)
    localStorage.setItem(motionPreference, next)
  }

  const label = animate ? 'Pause background animation' : 'Play background animation'
  const Icon = animate ? Pause : Play
  return <>
    <MosaicShaderBackground className="page-mosaic" scene="mosaic" accent="ice" trackWindow animated={animate} />
    <button className="button motion-toggle" type="button" aria-label={label} title={label} onClick={toggleMotion}>
      <Icon aria-hidden="true" size={17} />
    </button>
  </>
}
