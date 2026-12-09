import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { ArLyrics, EnLyrics, Level, LEVELS, useSettings } from '../store'
import { I, Inst, INST_NAME, InstIcon } from '../ui/icons'
import { Stars } from '../ui/bits'
import { BassRoot, GuitarBox, OPEN_SHAPES, PianoKeys } from '../ui/diagrams'
import { ccClass, ccStyle } from '../chordColor'

const VERSION = '2.0'

export function Splash({ onDone }: { onDone: () => void }) {
  useEffect(() => { const h = setTimeout(onDone, 2500); return () => clearTimeout(h) }, [onDone])
  return (
    <div className="n-splash" onClick={onDone}>
      <div className="glow" />
      <div className="logo"><I.logo /></div>
      <h1>Chord <span style={{ color: 'var(--accent)' }}>Lab</span></h1>
      <p>{t('Chords for any song')}</p>
      <div className="n-dots"><i /><i /><i /></div>
      <small className="ver">{t('Version')} {VERSION}</small>
    </div>
  )
}

export function Chip({ c, cls = '' }: { c: string; cls?: string }) {
  return <span className={ccClass(c, 'n-chord ' + cls)} style={ccStyle(c)}><bdi>{c}</bdi></span>
}

function Head({ n, of, onBack }: { n: number; of: number; onBack?: () => void }) {
  return (
    <>
      <div className="n-row" style={{ gap: 10 }}>
        {onBack ? <button className="n-iconbtn" onClick={onBack} aria-label={t('Back')}><I.back /></button> : <span style={{ width: 42 }} />}
        <div className="steps" style={{ flex: 1, marginTop: 0 }}>{Array.from({ length: of }).map((_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</div>
      </div>
      <div className="n-small n-muted" style={{ marginTop: 12 }}>{t('Step {n} of {of}', { n, of })}</div>
    </>
  )
}

type Step = 'role' | 'inst' | 'level' | 'ready' | 'view' | 'shapes' | 'names' | 'lyrics' | 'helpers' | 'summary'
type View = 'sheet' | 'bars' | 'beatgrid' | 'focus' | 'diagrams'
type Helpers = { chordColors: boolean; diagramStrip: boolean; autoScroll: boolean; lyricsOn: boolean }
const DEF = { view: 'sheet' as View, shapes: 'easy' as 'easy' | 'alt', names: 'letters' as 'letters' | 'solfege' | 'solfege_ar', ar: 'ar+franco' as ArLyrics, en: 'en' as EnLyrics, helpers: { chordColors: true, diagramStrip: true, autoScroll: true, lyricsOn: true } as Helpers }

/** small pictures of each song view, so people can see what they pick */
function ViewPic({ v }: { v: View }) {
  if (v === 'bars') return <div className="ob-pic bars"><span><b>G</b></span><span className="now"><b>D</b></span><span><b>Em</b></span><span><b>C</b></span></div>
  if (v === 'beatgrid') return <div className="ob-pic grid">{['G', '·', '·', '·', 'D', '·', 'Em', '·'].map((c, i) => <span key={i} className={i === 4 ? 'now' : ''}>{c}</span>)}</div>
  if (v === 'diagrams') return <div className="ob-pic dia"><div><small>NOW</small><GuitarBox frets={OPEN_SHAPES.G} width={34} /></div><div className="nx"><small>NEXT</small><GuitarBox frets={OPEN_SHAPES.D} width={28} /></div></div>
  if (v === 'focus') return <div className="ob-pic focus"><small>Here I am to worship</small><b><em>G</em> Here I am to bow down</b><small>Here I am to say</small></div>
  return <div className="ob-pic sheet"><div><em>G</em>       <em>D</em></div><div>Here I am to worship</div><div><em>Em</em>          <em>C</em></div><div>Here I am to bow down</div></div>
}
const VIEW_OPTS: { id: View; name: string; desc: string }[] = [
  { id: 'sheet', name: 'Chord sheet', desc: 'Chords on the exact words. Best for most songs.' },
  { id: 'bars', name: 'Bars', desc: 'Big bars, the bar playing now is framed.' },
  { id: 'beatgrid', name: 'Beat grid', desc: 'Chords on the exact beat, 4 beats per bar.' },
  { id: 'focus', name: 'Focus line', desc: 'One big line at a time, for the stage.' },
  { id: 'diagrams', name: 'Diagrams', desc: 'NOW and NEXT shapes for your instrument.' },
]

/** First launch: a few essential questions, then Quick start or Personalise (each step can be skipped). */
export function Onboarding({ only }: { only?: 'view' } = {}) {
  const s = useSettings()
  const [step, setStep] = useState<Step>(only ? 'view' : 'role')
  const [role, setRole] = useState<'singer' | 'musician'>(s.role || 'musician')
  const [inst, setInst] = useState<Inst>(['guitar', 'piano', 'bass'].includes(s.instrument) ? (s.instrument as Inst) : 'guitar')
  const [level, setLevel] = useState<Level>('beginner')
  const [view, setView] = useState<View>((s.songView as View) || DEF.view)
  const [shapes, setShapes] = useState<'easy' | 'alt'>(s.shapeStyle || DEF.shapes)
  const [names, setNames] = useState(s.notation || DEF.names)
  const [ar, setAr] = useState<ArLyrics>(s.arLyrics || DEF.ar)
  const [en, setEn] = useState<EnLyrics>(s.enLyrics || DEF.en)
  const [helpers, setHelpers] = useState<Helpers>(DEF.helpers)
  const [fromSummary, setFromSummary] = useState(false)
  const essential: Step[] = role === 'singer' ? ['role', 'ready'] : ['role', 'inst', 'level', 'ready']
  const personal: Step[] = role === 'singer' ? ['view', 'names', 'lyrics', 'helpers'] : ['view', 'shapes', 'names', 'lyrics', 'helpers']
  const flow: Step[] = [...essential, ...personal, 'summary']
  const idx = flow.indexOf(step)
  const go = (st: Step) => setStep(st)
  const next = () => { if (only) return finish(); if (fromSummary) { setFromSummary(false); return go('summary') } go(flow[idx + 1]) }
  const back = () => { if (fromSummary) { setFromSummary(false); return go('summary') } go(flow[Math.max(0, idx - 1)]) }
  // Android back button / browser back steps back through setup instead of leaving it
  useEffect(() => {
    if (idx <= 0) return
    history.pushState({ onb: step }, '')
    const h = () => back()
    addEventListener('popstate', h)
    return () => removeEventListener('popstate', h)
  }, [step])

  const finish = (quick = false) => {
    if (only) return s.set({ setup2: true, songView: view })
    const v = quick ? DEF : { view, shapes, names, ar, en, helpers }
    s.set({
      onboarded: true, setup2: true, role, songView: v.view, shapeStyle: v.shapes, notation: v.names, arLyrics: v.ar, enLyrics: v.en, ...v.helpers,
      ...(only ? {} : role === 'musician' ? { instrument: inst, tuning: 'standard', level } : { level: 'beginner' }),
    })
  }
  const skipAll = () => go('summary')
  const foot = (canSkip = true) => (
    <div className="foot">
      <button className="primary n-btn block" onClick={next}>{only ? t('Save') : fromSummary ? t('Done') : t('Continue')}</button>
      {canSkip && !fromSummary && !only && <div className="ob-skips"><button className="n-btn ghost" onClick={next}>{t('Skip')}</button><button className="n-btn ghost" onClick={skipAll}>{t('Skip all')}</button></div>}
    </div>
  )
  const pHead = (title: string, sub: string) => {
    const k = personal.indexOf(step) + 1
    return <>
      {!only && <><div className="n-row" style={{ gap: 10 }}>
        <button className="n-iconbtn" onClick={back} aria-label={t('Back')}><I.back /></button>
        <div className="steps" style={{ flex: 1, marginTop: 0 }}>{personal.map((_, i) => <i key={i} className={i < k ? 'on' : ''} />)}</div>
      </div>
      <div className="n-small n-muted" style={{ marginTop: 12 }}>{t('Personalise · {n} of {of}', { n: k, of: personal.length })}</div></>}
      <h1>{t(title)}</h1><p className="sub">{t(sub)}</p>
    </>
  }
  const of = essential.length - 1

  if (step === 'role') return (
    <div className="n-onb">
      <Head n={1} of={of} />
      <h1>{t('Are you a singer or a musician?')}</h1>
      <p className="sub">{t("We'll set up Chord Lab around you. You can change this later in Settings.")}</p>
      <button className={'n-choice' + (role === 'singer' ? ' on' : '')} onClick={() => setRole('singer')}>
        <span className="ic"><I.mic style={{ width: 32, height: 32, color: '#E9A8F2' }} /></span>
        <span className="n-grow"><b>{t('Singer')}</b><span>{t('Lyrics with chords on the words, and change the key to fit my voice')}</span></span><i className="tick" />
      </button>
      <button className={'n-choice' + (role === 'musician' ? ' on' : '')} onClick={() => setRole('musician')}>
        <span className="ic" style={{ background: 'var(--accent)' }}><I.logo style={{ width: 34, height: 36 }} /></span>
        <span className="n-grow"><b>{t('Musician')}</b><span>{t('Chord diagrams for my instrument, play along with any song')}</span></span><i className="tick" />
      </button>
      <div className="foot"><button className="primary n-btn block" onClick={next}>{t('Continue')}</button></div>
    </div>
  )

  if (step === 'inst') return (
    <div className="n-onb">
      <Head n={2} of={of} onBack={back} />
      <h1>{t('What do you play?')}</h1>
      <p className="sub">{t('Chord diagrams show for it everywhere. You can switch on any song.')}</p>
      {(['guitar', 'piano', 'bass'] as Inst[]).map((i) => (
        <button key={i} className={'n-choice' + (inst === i ? ' on' : '')} onClick={() => setInst(i)}>
          <span className="ic" style={{ height: 70 }}><InstIcon inst={i} size={i === 'piano' ? 50 : 60} /></span>
          <span className="n-grow"><b>{t(INST_NAME[i])}</b><span>{t(i === 'guitar' ? 'Chord boxes, capo and strumming' : i === 'piano' ? "The chord's keys, with fingers and inversions" : 'Root notes and bass lines for every chord')}</span></span><i className="tick" />
        </button>
      ))}
      <p className="n-small n-muted" style={{ textAlign: 'center' }}>{t('Drums, percussion and tabla are in the Play tab.')}</p>
      <div className="foot"><button className="primary n-btn block" onClick={next}>{t('Continue')}</button></div>
    </div>
  )

  if (step === 'level') return (
    <div className="n-onb">
      <Head n={3} of={of} onBack={back} />
      <h1>{t('Choose your chord level')}</h1>
      <p className="sub">{t('Pick what you can play. You can change it on any song.')}</p>
      {LEVELS.map((l) => (
        <button key={l.id} className={'n-choice' + (level === l.id ? ' on' : '')} onClick={() => setLevel(l.id)} style={{ alignItems: 'flex-start' }}>
          <span className="n-grow">
            <b>{t(l.name)}{l.id === 'beginner' && <span className="n-badge acc" style={{ marginInlineStart: 8 }}>{t('Best to start')}</span>}</b>
            <Stars n={l.stars} size={15} />
            <span style={{ display: 'block', margin: '4px 0 8px' }}>{t(l.desc)}</span>
            <span className="n-chordrow">{l.demo.map((c, k) => <span key={k} className={'n-chord sm'} style={level === l.id ? { background: '#2A2312', color: 'var(--accent)' } : undefined}><bdi>{c}</bdi></span>)}</span>
          </span><i className="tick" />
        </button>
      ))}
      <div className="foot"><button className="primary n-btn block" onClick={next}>{t('Continue')}</button></div>
    </div>
  )

  if (step === 'ready') return (
    <div className="n-onb">
      <div className="n-row"><button className="n-iconbtn" onClick={back} aria-label={t('Back')}><I.back /></button></div>
      <div className="n-confirm">
        <div className="big" style={{ position: 'relative' }}>{role === 'musician' ? <InstIcon inst={inst} size={inst === 'piano' ? 84 : 100} /> : <I.mic style={{ width: 70, height: 70, color: '#E9A8F2' }} />}</div>
        <h1>{t("You're ready")}</h1>
        <p className="sub">{t('Start now with our best settings, or take a minute to personalise how songs look.')}</p>
        <div className="card ob-defaults">
          <div><span>{t('Song view')}</span><b>{t('Chord sheet')}</b></div>
          {role === 'musician' && <div><span>{t('Chord shapes')}</span><b>{t('Easiest shapes')}</b></div>}
          <div><span>{t('Chord names')}</span><b>C D E</b></div>
          <div><span>{t('Arabic lyrics')}</span><b>{t('Arabic')} + Franco</b></div>
          <div><span>{t('English lyrics')}</span><b>{t('English only')}</b></div>
          <div><span>{t('Helpers')}</span><b>{t('All on')}</b></div>
        </div>
      </div>
      <div className="foot">
        <button className="primary n-btn block" onClick={() => finish(true)}>{t('Quick start')}</button>
        <button className="n-btn block" onClick={next}>{t('Personalise')} ({personal.length} {t('steps')})</button>
      </div>
    </div>
  )

  if (step === 'view') return (
    <div className="n-onb">
      {pHead(only ? 'How should songs look?' : 'How should songs look?', 'Every song opens this way. You can switch on any song from the View menu.')}
      <div className="ob-views">
        {VIEW_OPTS.filter((v) => role === 'musician' || v.id !== 'diagrams').map((v) => (
          <button key={v.id} className={'ob-view' + (view === v.id ? ' on' : '')} onClick={() => setView(v.id)}>
            <ViewPic v={v.id} /><b>{t(v.name)}{v.id === DEF.view && <span className="n-badge acc">{t('Best')}</span>}</b><small>{t(v.desc)}</small>
          </button>
        ))}
      </div>
      {foot()}
    </div>
  )

  if (step === 'shapes') return (
    <div className="n-onb">
      {pHead('Which chord shapes?', 'How chords are drawn for your instrument. Tap any diagram in a song to pick another shape.')}
      {inst === 'guitar' ? <>
        <button className={'n-choice' + (shapes === 'easy' ? ' on' : '')} onClick={() => setShapes('easy')}><span className="ob-shp"><GuitarBox frets={OPEN_SHAPES.G} width={54} /><GuitarBox frets={OPEN_SHAPES.C} width={54} /></span><span className="n-grow"><b>{t('Easiest shapes')} <span className="n-badge acc">{t('Best')}</span></b><span>{t('Open chords near the top of the neck')}</span></span><i className="tick" /></button>
        <button className={'n-choice' + (shapes === 'alt' ? ' on' : '')} onClick={() => setShapes('alt')}><span className="ob-shp"><GuitarBox frets={[3, 5, 5, 4, 3, 3]} width={54} /><GuitarBox frets={[null, 3, 5, 5, 5, 3]} width={54} /></span><span className="n-grow"><b>{t('Barre shapes')}</b><span>{t('Movable shapes up the neck')}</span></span><i className="tick" /></button>
      </> : inst === 'piano' ? <>
        <button className={'n-choice' + (shapes === 'easy' ? ' on' : '')} onClick={() => setShapes('easy')}><span className="ob-shp"><PianoKeys chord="C" width={70} /></span><span className="n-grow"><b>{t('Root position')} <span className="n-badge acc">{t('Best')}</span></b><span>{t('C E G — the chord as it is built')}</span></span><i className="tick" /></button>
        <button className={'n-choice' + (shapes === 'alt' ? ' on' : '')} onClick={() => setShapes('alt')}><span className="ob-shp"><PianoKeys chord="C/E" width={70} /></span><span className="n-grow"><b>{t('1st inversion')}</b><span>{t('E G C — smoother moves between chords')}</span></span><i className="tick" /></button>
      </> : <>
        <button className={'n-choice' + (shapes === 'easy' ? ' on' : '')} onClick={() => setShapes('easy')}><span className="ob-shp"><BassRoot chord="G" width={70} /></span><span className="n-grow"><b>{t('Root on the low strings')} <span className="n-badge acc">{t('Best')}</span></b><span>{t('Deep, simple root notes')}</span></span><i className="tick" /></button>
        <button className={'n-choice' + (shapes === 'alt' ? ' on' : '')} onClick={() => setShapes('alt')}><span className="ob-shp"><BassRoot chord="D" width={70} /></span><span className="n-grow"><b>{t('Root nearest the last note')}</b><span>{t('Less moving up and down the neck')}</span></span><i className="tick" /></button>
      </>}
      {foot()}
    </div>
  )

  if (step === 'names') return (
    <div className="n-onb">
      {pHead('How should chord names look?', 'Used on every chord in every song.')}
      {([['letters', 'Letters', 'C   D   Em   G', 'Best'], ['solfege', 'Do Re Mi', 'Do   Re   Mim   Sol', ''], ['solfege_ar', 'Arabic Do Re Mi', 'دو   ري   مي م   صول', '']] as const).map(([k, n, ex, best]) => (
        <button key={k} className={'n-choice' + (names === k ? ' on' : '')} onClick={() => setNames(k)}>
          <span className="n-grow"><b>{t(n)}{best && <span className="n-badge acc" style={{ marginInlineStart: 8 }}>{t(best)}</span>}</b><span className="ob-names" dir="auto">{ex}</span></span><i className="tick" />
        </button>
      ))}
      {foot()}
    </div>
  )

  if (step === 'lyrics') {
    const opt = <T extends string>(cur: T, set: (v: T) => void, v: T, name: string, top: string, sub?: string, rtlTop = false) => (
      <button className={'n-lopt' + (cur === v ? ' on' : '')} onClick={() => set(v)}>
        <b>{name}</b>
        <span className="mini"><span dir={rtlTop ? 'rtl' : 'ltr'} className={rtlTop ? 'ar' : ''}>{top}</span>{sub && <small dir={/[؀-ۿ]/.test(sub) ? 'rtl' : 'ltr'}>{sub}</small>}</span>
      </button>
    )
    return (
      <div className="n-onb">
        {pHead('How should lyrics show?', 'Pick for Arabic and English songs. Change it any time.')}
        <div className="n-lh"><span className="n-badge acc">عربي</span>{t('Arabic songs')}</div>
        <div className="n-lcol">
          {opt(ar, setAr, 'ar', t('Arabic only'), 'آتي إليكَ يا يسوعُ بكلِّ قلبي', undefined, true)}
          {opt(ar, setAr, 'ar+franco', t('Arabic + Franco'), 'آتي إليكَ يا يسوعُ بكلِّ قلبي', 'ati elaika ya yasou3 bi kol qalbi', true)}
          {opt(ar, setAr, 'ar+en', t('Arabic + English translation'), 'آتي إليكَ يا يسوعُ بكلِّ قلبي', 'I come to You, Jesus, with all my heart', true)}
        </div>
        <div className="n-lh"><span className="n-badge" style={{ background: '#13283A', color: 'var(--blue)' }}>EN</span>{t('English songs')}</div>
        <div className="n-lcol">
          {opt(en, setEn, 'en', t('English only'), 'Here I am to worship, here I am to bow down')}
          {opt(en, setEn, 'en+arletters', t('English + Arabic letters'), 'Here I am to worship, here I am to bow down', 'هير آي آم تو وورشيب، هير آي آم تو باو داون')}
          {opt(en, setEn, 'en+ar', t('English + Arabic translation'), 'Here I am to worship, here I am to bow down', 'ها أنا هنا لأسجد، ها أنا هنا لأنحني')}
        </div>
        {foot()}
      </div>
    )
  }

  if (step === 'helpers') {
    const row = (k: keyof Helpers, n: string, d: string) => (
      <label key={k} className="n-toggle ob-help"><span className="n-grow"><b>{t(n)}</b><div className="n-small n-muted">{t(d)}</div></span>
        <button className={'n-switch' + (helpers[k] ? ' on' : '')} onClick={() => setHelpers({ ...helpers, [k]: !helpers[k] })} /></label>
    )
    return (
      <div className="n-onb">
        {pHead('Helpers while you play', 'All on is best to start. Turn off what you don\'t need.')}
        {row('chordColors', 'Chord colours', 'Each chord has its own colour, easy to spot')}
        {role === 'musician' && row('diagramStrip', 'Diagrams under the song', 'The shapes of the song’s chords, always in view')}
        {row('autoScroll', 'Follow the song', 'The page scrolls with the music')}
        {row('lyricsOn', 'Show lyrics', 'Chords on the words when the song has lyrics')}
        {foot()}
      </div>
    )
  }

  // summary with Change links
  const nm = (k: string) => ({ letters: 'C D E', solfege: 'Do Re Mi', solfege_ar: 'دو ري مي' } as Record<string, string>)[k] || k
  const arName = { ar: t('Arabic'), 'ar+franco': t('Arabic') + ' + Franco', 'ar+en': t('Arabic') + ' + ' + t('English') }[ar]
  const enName = { en: t('English only'), 'en+arletters': t('English') + ' + ' + t('Arabic letters'), 'en+ar': t('English') + ' + ' + t('Arabic') }[en]
  const onCount = Object.values(helpers).filter(Boolean).length
  const rows: [Step, string, string][] = [
    ['view', 'Song view', VIEW_OPTS.find((v) => v.id === view)!.name],
    ...(role === 'musician' ? [['shapes', 'Chord shapes', shapes === 'easy' ? (inst === 'piano' ? 'Root position' : inst === 'bass' ? 'Root on the low strings' : 'Easiest shapes') : inst === 'piano' ? '1st inversion' : inst === 'bass' ? 'Root nearest the last note' : 'Barre shapes'] as [Step, string, string]] : []),
    ['names', 'Chord names', nm(names)],
    ['lyrics', 'Lyrics', `${arName} · ${enName}`],
    ['helpers', 'Helpers', onCount === 4 ? t('All on') : t('{n} on', { n: onCount })],
  ]
  return (
    <div className="n-onb">
      <div className="n-row"><button className="n-iconbtn" onClick={() => go('helpers')} aria-label={t('Back')}><I.back /></button></div>
      <h1>{t('Your setup')}</h1>
      <p className="sub">{t('Everything can be changed later in Settings.')}</p>
      <div className="card ob-sum">
        {role === 'musician' && <div><span>{t('Instrument')}</span><b>{t(INST_NAME[inst])} · {t(LEVELS.find((l) => l.id === level)!.name)}</b><button className="n-chipbtn" onClick={() => go('inst')}>{t('Change')}</button></div>}
        {rows.map(([st, n, v]) => <div key={st}><span>{t(n)}</span><b>{t(v)}</b><button className="n-chipbtn" onClick={() => { setFromSummary(true); go(st) }}>{t('Change')}</button></div>)}
      </div>
      <div className="foot"><button className="primary n-btn block" onClick={() => finish()}>{t("Let's start")}</button></div>
    </div>
  )
}
