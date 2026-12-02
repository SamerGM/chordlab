import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { Level, LEVELS, useSettings } from '../store'
import { I, Inst, INST_NAME, InstIcon } from '../ui/icons'
import { ccClass, ccStyle } from '../chordColor'

export function Splash({ onDone }: { onDone: () => void }) {
  useEffect(() => { const h = setTimeout(onDone, 2000); return () => clearTimeout(h) }, [onDone])
  return (
    <div className="n-splash" onClick={onDone}>
      <div className="logo"><I.logo /></div>
      <h1>ChordLab</h1>
      <p>{t('Chords for any song')}</p>
    </div>
  )
}

export function Chip({ c, cls = '' }: { c: string; cls?: string }) {
  return <span className={ccClass(c, 'n-chord ' + cls)} style={ccStyle(c)}><bdi>{c}</bdi></span>
}

function Steps({ n, of }: { n: number; of: number }) {
  return <div className="steps">{Array.from({ length: of }).map((_, i) => <i key={i} className={i <= n ? 'on' : ''} />)}</div>
}

/** First launch: singer or musician → favourite instrument → chord complexity → confirm. Asked only once. */
export function Onboarding() {
  const s = useSettings()
  const [step, setStep] = useState<'role' | 'inst' | 'level' | 'confirm'>('role')
  const [role, setRole] = useState<'singer' | 'musician'>('musician')
  const [inst, setInst] = useState<Inst>(['guitar', 'piano', 'bass'].includes(s.instrument) ? (s.instrument as Inst) : 'guitar')
  const [level, setLevel] = useState<Level>('beginner')
  const finish = (p: Partial<Parameters<typeof s.set>[0]>) => s.set({ onboarded: true, ...p })

  if (step === 'role') return (
    <div className="n-onb">
      <Steps n={0} of={3} />
      <h1>{t('Are you a singer or a musician?')}</h1>
      <p className="sub">{t('We will set up the app around you. You can change this later in Settings.')}</p>
      <button className={'n-choice' + (role === 'singer' ? ' on' : '')} onClick={() => setRole('singer')}>
        <span className="ic"><I.sing style={{ width: 30, height: 30, color: '#E9A8F2' }} /></span>
        <span className="n-grow"><b>{t('Singer')}</b><span>{t('Lyrics with chords, key and transpose for my voice')}</span></span><i className="tick" />
      </button>
      <button className={'n-choice' + (role === 'musician' ? ' on' : '')} onClick={() => setRole('musician')}>
        <span className="ic"><InstIcon inst="guitar" size={46} /></span>
        <span className="n-grow"><b>{t('Musician')}</b><span>{t('Chord diagrams for my instrument, play along')}</span></span><i className="tick" />
      </button>
      <div className="foot">
        <button className="primary n-btn block" onClick={() => role === 'singer'
          ? finish({ role: 'singer', songView: s.songView || 'sheet' })
          : setStep('inst')}>{t('Continue')}</button>
      </div>
    </div>
  )

  if (step === 'inst') return (
    <div className="n-onb">
      <Steps n={1} of={3} />
      <h1>{t('What do you play?')}</h1>
      <p className="sub">{t('This becomes your favourite: chord diagrams show for it everywhere.')}</p>
      {(['guitar', 'piano', 'bass'] as Inst[]).map((i) => (
        <button key={i} className={'n-choice' + (inst === i ? ' on' : '')} onClick={() => setInst(i)}>
          <span className="ic"><InstIcon inst={i} size={46} /></span>
          <span className="n-grow"><b>{t(INST_NAME[i])}</b><span>{t(i === 'guitar' ? 'Chord boxes, capo, strumming' : i === 'piano' ? 'Keyboard chord shapes, both hands' : 'Bass notes and root lines')}</span></span><i className="tick" />
        </button>
      ))}
      <div className="foot">
        <button className="primary n-btn block" onClick={() => setStep('level')}>{t('Continue')}</button>
        <button className="n-btn ghost" onClick={() => setStep('role')}>{t('Back')}</button>
      </div>
    </div>
  )

  if (step === 'level') return (
    <div className="n-onb">
      <Steps n={2} of={3} />
      <h1>{t('How should chords look?')}</h1>
      <p className="sub">{t('Same song, different detail. Switch any time on the song screen.')}</p>
      {LEVELS.map((l) => (
        <button key={l.id} className={'n-choice' + (level === l.id ? ' on' : '')} onClick={() => setLevel(l.id)}>
          <span className="ic"><span className="n-lvlicon">{l.icon}</span></span>
          <span className="n-grow"><b>{t(l.name)}{l.id === 'beginner' && <span className="n-badge acc" style={{ marginInlineStart: 8 }}>{t('Recommended')}</span>}</b>
            <span className="n-chordrow">{l.demo.map((c, k) => <Chip key={k} c={c} cls="sm" />)}</span></span><i className="tick" />
        </button>
      ))}
      <div className="foot">
        <button className="primary n-btn block" onClick={() => setStep('confirm')}>{t('Continue')}</button>
        <button className="n-btn ghost" onClick={() => setStep('inst')}>{t('Back')}</button>
      </div>
    </div>
  )

  const lv = LEVELS.find((l) => l.id === level)!
  return (
    <div className="n-onb">
      <div className="n-confirm">
        <div className="big"><InstIcon inst={inst} size={88} /></div>
        <h1>{t(INST_NAME[inst])} · {t(lv.name)} {t('chords?')}</h1>
        <p className="sub">{t('Songs will open with {inst} diagrams and {level} chords.', { inst: t(INST_NAME[inst]), level: t(lv.name) })}</p>
        <div className="n-chordrow" style={{ justifyContent: 'center' }}>{lv.demo.map((c, k) => <Chip key={k} c={c} />)}</div>
      </div>
      <div className="foot">
        <button className="primary n-btn block" onClick={() => finish({ role: 'musician', instrument: inst, tuning: 'standard', level })}>{t("Yes, let's go")}</button>
        <button className="n-btn ghost" onClick={() => setStep('inst')}>{t('Change')}</button>
      </div>
    </div>
  )
}
