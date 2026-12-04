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

type Step = 'role' | 'inst' | 'level' | 'lyrics' | 'confirm'

/** First launch: singer or musician → instrument → chord level → lyrics language → confirm. Asked once. */
export function Onboarding() {
  const s = useSettings()
  const [step, setStep] = useState<Step>('role')
  const [role, setRole] = useState<'singer' | 'musician'>('musician')
  const [inst, setInst] = useState<Inst>(['guitar', 'piano', 'bass'].includes(s.instrument) ? (s.instrument as Inst) : 'guitar')
  const [level, setLevel] = useState<Level>('beginner')
  const [ar, setAr] = useState<ArLyrics>(s.arLyrics || 'ar+franco')
  const [en, setEn] = useState<EnLyrics>(s.enLyrics || 'en')
  const flow: Step[] = role === 'singer' ? ['role', 'lyrics', 'confirm'] : ['role', 'inst', 'level', 'lyrics', 'confirm']
  const idx = flow.indexOf(step)
  const of = flow.length - 1
  const next = () => setStep(flow[idx + 1])
  const back = () => setStep(flow[Math.max(0, idx - 1)])
  // Android back button / browser back steps back through setup instead of leaving it
  useEffect(() => {
    if (idx <= 0) return
    history.pushState({ onb: step }, '')
    const h = () => back()
    addEventListener('popstate', h)
    return () => removeEventListener('popstate', h)
  }, [step])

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
      <p className="sub">{t('This becomes your favourite ★. Chord diagrams show for it everywhere.')}</p>
      {(['guitar', 'piano', 'bass'] as Inst[]).map((i) => (
        <button key={i} className={'n-choice' + (inst === i ? ' on' : '')} onClick={() => setInst(i)}>
          <span className="ic" style={{ height: 70 }}><InstIcon inst={i} size={i === 'piano' ? 50 : 60} /></span>
          <span className="n-grow"><b>{t(INST_NAME[i])}</b><span>{t(i === 'guitar' ? 'Chord boxes, capo and strumming' : i === 'piano' ? "The chord's keys, with fingers and inversions" : 'Root notes and bass lines for every chord')}</span></span><i className="tick" />
        </button>
      ))}
      <p className="n-small n-muted" style={{ textAlign: 'center' }}>{t('Drums? Beats, pads and the metronome are in Play and Tools.')}</p>
      <div className="foot"><button className="primary n-btn block" onClick={next}>{t('Continue')}</button><button className="n-btn ghost" onClick={back}>{t('Back')}</button></div>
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
      <div className="foot"><button className="primary n-btn block" onClick={next}>{t('Continue')}</button><button className="n-btn ghost" onClick={back}>{t('Back')}</button></div>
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
        <Head n={of} of={of} onBack={back} />
        <h1>{t('How should lyrics show?')}</h1>
        <p className="sub">{t('Pick for Arabic and English songs. Change it any time.')}</p>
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
        <div className="card n-small n-muted" style={{ display: 'flex', gap: 8, marginTop: 14 }}><I.sheet style={{ width: 18, color: 'var(--accent)', flex: 'none' }} />{t('Other languages show as sung, with an optional translation.')}</div>
        <div className="foot"><button className="primary n-btn block" onClick={next}>{t('Continue')}</button><button className="n-btn ghost" onClick={back}>{t('Back')}</button></div>
      </div>
    )
  }

  const lv = LEVELS.find((l) => l.id === level)!
  const arName = { ar: t('Arabic'), 'ar+franco': t('Arabic') + ' + Franco', 'ar+en': t('Arabic') + ' + ' + t('English') }[ar]
  const enName = { en: t('English only'), 'en+arletters': t('English') + ' + ' + t('Arabic letters'), 'en+ar': t('English') + ' + ' + t('Arabic') }[en]
  const finish = () => s.set({ onboarded: true, role, arLyrics: ar, enLyrics: en, ...(role === 'musician' ? { instrument: inst, tuning: 'standard', level } : { level: 'beginner', songView: s.songView || 'sheet' }) })
  return (
    <div className="n-onb">
      <div className="n-row"><button className="n-iconbtn" onClick={back} aria-label={t('Back')}><I.back /></button></div>
      <div className="n-confirm">
        {role === 'musician' ? <>
          <div className="big" style={{ position: 'relative' }}><InstIcon inst={inst} size={inst === 'piano' ? 84 : 100} /><span className="star"><I.star style={{ width: 18, height: 18, color: '#1A1206' }} /></span></div>
          <h1>{t('{inst} with {level} chords?', { inst: t(INST_NAME[inst]), level: t(lv.name) })}</h1>
          <Stars n={lv.stars} size={18} />
          <p className="sub" style={{ marginTop: 8 }}>{t('Every song will open with {inst} diagrams and {level} chords. You can switch on any song.', { inst: t(INST_NAME[inst]).toLowerCase(), level: t(lv.name).toLowerCase() })}</p>
          <div className="n-row" style={{ justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
            {['G', 'D', 'Em', 'C'].map((c) => (
              <div key={c} className="card" style={{ padding: '6px 6px 4px', textAlign: 'center' }}>
                <b style={{ color: 'var(--accent)' }}>{c}</b>
                {inst === 'guitar' ? <GuitarBox frets={OPEN_SHAPES[c]} width={54} /> : inst === 'piano' ? <div style={{ marginTop: 4 }}><PianoKeys chord={c} width={66} /></div> : <BassRoot chord={c} width={66} />}
              </div>))}
          </div>
        </> : <>
          <div className="big"><I.mic style={{ width: 70, height: 70, color: '#E9A8F2' }} /></div>
          <h1>{t('Ready to sing?')}</h1>
          <p className="sub">{t('Songs open with chords on the lyrics, and you can change the key to fit your voice.')}</p>
        </>}
        <p className="n-small" style={{ marginTop: 14 }}><span className="n-muted">{t('Lyrics')}:</span> {arName} · {enName}</p>
      </div>
      <div className="foot"><button className="primary n-btn block" onClick={finish}>{t("Yes, let's start")}</button><button className="n-btn ghost" onClick={back}>{t('Back')}</button></div>
    </div>
  )
}
