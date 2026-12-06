import { useEffect, useRef, useState } from 'react';

const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const nowTime = () =>
  new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
// In-progress sessions are saved to localStorage on every change so a
// page reload (iOS tab kill, app switch) resumes instead of resetting.
const SAVE_KEY = 'guide-session-v1';
const loadSave = () => {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; }
};
const clearSave = () => { try { localStorage.removeItem(SAVE_KEY); } catch {} };
// Stopwatch for time-based sets: Start runs it, Stop records the
// elapsed seconds as the set's value and checks the set off.
function TimerButton({ onStop }) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(0);
  const intRef = useRef(null);
  const clear = () => { if (intRef.current) clearInterval(intRef.current); intRef.current = null; };
  useEffect(() => clear, []);
  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const start = () => {
    startRef.current = Date.now();
    setElapsed(0);
    setRunning(true);
    intRef.current = setInterval(
      () => setElapsed(Math.floor((Date.now() - startRef.current) / 1000)), 250);
  };
  const stop = () => {
    clear();
    const secs = Math.max(1, Math.round((Date.now() - startRef.current) / 1000));
    setRunning(false);
    setElapsed(secs);
    onStop(secs);
  };
  return (
    <span className="timerwrap">
      {(!running && elapsed > 0) && <span className="timerlive">{fmt(elapsed)}</span>}
      <button className="timerbtn" onClick={start}>Timer</button>
      {running && (
        <div className="timerfull" onClick={stop}>
          <div className="timerfulltime">{fmt(elapsed)}</div>
          <div className="timerfullhint">Tap anywhere to stop</div>
        </div>
      )}
    </span>
  );
}

// A step with set rows is a loggable step (lifts, balance, and the
// set-based mobility steps in standalone mobility workouts).
const isLiftStep = (s) => s && !!s.sets;

// Build the set rows for a step at a given set count.
function buildRows(step, setCount) {
  const rows = [];
  for (let i = 1; i <= setCount; i++) {
    if (step.per_side) {
      for (const side of ['L', 'R']) {
        rows.push({ key: `${i}-${side}`, label: `Set ${i} · ${side === 'L' ? 'Left' : 'Right'}`,
                    exercise: `${step.name} (${side})`, set_number: i,
                    value: step.reps, weight: step.default_weight ?? '' });
      }
    } else {
      rows.push({ key: `${i}`, label: `Set ${i}`, exercise: step.name,
                  set_number: i, value: step.reps, weight: step.default_weight ?? '' });
    }
  }
  return rows;
}

export default function App() {
  const [workouts, setWorkouts] = useState([]);
  const [workout, setWorkout] = useState(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [data, setData] = useState({}); // stepIdx -> {setCount, rows, done}
  const [showImg, setShowImg] = useState(false);
  const [location, setLocation] = useState('YMCA');
  const [startTime, setStartTime] = useState('');
  const [finished, setFinished] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null); // {rows} on success
  const [submitError, setSubmitError] = useState('');
  const [saved, setSaved] = useState(loadSave); // resumable session, if any
  const [sessionDate, setSessionDate] = useState(today());
  const scrollBottomRef = useRef(false);

  useEffect(() => {
    fetch('/api/workouts').then((r) => r.json()).then(setWorkouts);
  }, []);

  // Persist the in-progress session on every change; clear it once
  // submitted so a reload after submit starts clean.
  useEffect(() => {
    if (!workout || submitted) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        workoutId: workout.id, workoutName: workout.name,
        stepCount: workout.steps.length, stepIdx, data,
        location, startTime, finished, date: sessionDate,
        savedAt: nowTime(),
      }));
    } catch {}
  }, [workout, stepIdx, data, location, startTime, finished, sessionDate, submitted]);

  const step = workout?.steps[stepIdx];
  const cur = data[stepIdx];

  function ensureStep(idx, w) {
    if (data[idx]) return;
    const s = w.steps[idx];
    setData((d) => ({ ...d, [idx]: {
      setCount: s.sets || 0,
      rows: s.sets ? buildRows(s, s.sets) : [],
      done: {},
    } }));
  }

  function start(w) {
    setWorkout(w); setStepIdx(0); setData({}); setFinished(false);
    setSubmitted(null); setSubmitError(''); setStartTime(nowTime());
    setSessionDate(today()); setSaved(null);
    const s = w.steps[0];
    setData({ 0: { setCount: s.sets || 0, rows: s.sets ? buildRows(s, s.sets) : [], done: {} } });
    setShowImg(false);
  }

  function resume() {
    const w = workouts.find((x) => x.id === saved.workoutId);
    if (!w) { clearSave(); setSaved(null); return; }
    setWorkout(w); setStepIdx(Math.min(saved.stepIdx, w.steps.length - 1));
    setData(saved.data || {}); setLocation(saved.location || 'YMCA');
    setStartTime(saved.startTime || ''); setFinished(!!saved.finished);
    setSessionDate(saved.date || today());
    setSubmitted(null); setSubmitError(''); setShowImg(false);
  }

  function discardSaved() { clearSave(); setSaved(null); }

  function go(idx) {
    ensureStep(idx, workout);
    scrollBottomRef.current = true;
    setStepIdx(idx);
    setShowImg(false);
  }

  // After Next/Previous, land at the bottom of the new step's page
  // (where the set rows and nav buttons are) instead of wherever
  // the scroll position happened to be.
  useEffect(() => {
    if (!scrollBottomRef.current) return;
    scrollBottomRef.current = false;
    requestAnimationFrame(() =>
      window.scrollTo(0, document.documentElement.scrollHeight));
  }, [stepIdx]);

  function patchCur(patch) {
    setData((d) => ({ ...d, [stepIdx]: { ...d[stepIdx], ...patch } }));
  }

  function changeSetCount(delta) {
    const n = Math.max(1, cur.setCount + delta);
    const fresh = buildRows(step, n);
    const merged = fresh.map((r) => {
      const old = cur.rows.find((x) => x.key === r.key);
      return old ? { ...r, value: old.value, weight: old.weight } : r;
    });
    patchCur({ setCount: n, rows: merged });
  }

  function setRow(key, field, value) {
    patchCur({ rows: cur.rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)) });
  }

  // Completed exercises across the whole session, for the end summary/submit.
  function completedExercises() {
    if (!workout) return [];
    const out = [];
    workout.steps.forEach((s, i) => {
      if (!isLiftStep(s) || !data[i]) return;
      const doneRows = data[i].rows.filter((r) => data[i].done[r.key]);
      if (doneRows.length) out.push({ step: s, rows: doneRows });
    });
    return out;
  }

  async function submit() {
    const exercises = completedExercises().map(({ step: s, rows }) => ({
      exercise: s.name,
      sets: rows.map((r) => ({
        exercise: r.exercise, set_number: r.set_number,
        reps: s.metric === 'time' ? '' : (Number(r.value) || 0),
        time_sec: s.metric === 'time' ? (Number(r.value) || 0) : '',
        weight_lb: s.metric === 'weight' ? r.weight : '',
        metric_type: s.metric === 'time' ? 'time' : 'weight',
      })),
    }));
    setSubmitting(true); setSubmitError('');
    try {
      const res = await fetch('/api/log-session', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: sessionDate, workout_id: workout.id,
          workout_name: workout.name, location, start_time: startTime, exercises }),
      });
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || 'submit failed');
      clearSave(); setSaved(null);
      setSubmitted({ rows: j.rows });
    } catch (e) {
      setSubmitError(String(e.message || e));
    }
    setSubmitting(false);
  }

  if (!workout) {
    return (
      <div className="wrap">
        <h1>Workout Guide</h1>
        <p className="sub">Pick today's workout. One step at a time, like the gym session. Nothing is sent to the Health Log until you submit at the end.</p>
        <label className="loc">Location
          <input value={location} onChange={(e) => setLocation(e.target.value)} />
        </label>
        {saved && (
          <div className="card">
            <p className="target">Saved session: {saved.workoutName} — step {Math.min(saved.stepIdx + 1, saved.stepCount)} of {saved.stepCount}, saved {saved.savedAt}{saved.date !== today() ? ` on ${saved.date}` : ''}</p>
            <div className="navrow">
              <button className="navbtn primary" onClick={resume}>Resume workout</button>
              <button className="navbtn" onClick={discardSaved}>Discard</button>
            </div>
          </div>
        )}
        {workouts.map((w) => (
          <button key={w.id} className="pick" onClick={() => start(w)}>
            <span className="pick-name">{w.name}</span>
            <span className="pick-sub">{w.subtitle} · {w.steps.length} steps</span>
          </button>
        ))}
      </div>
    );
  }

  if (finished) {
    const doneList = completedExercises();
    return (
      <div className="wrap">
        <h1>{workout.name} — review & submit</h1>
        {doneList.length ? (
          <ul className="logged">
            {doneList.map(({ step: s, rows }, i) => (
              <li key={i}><strong>{s.name}</strong> — {rows.map((r) =>
                s.metric === 'time' ? `${r.value}s` : `${r.value}${s.metric === 'weight' ? ` × ${r.weight} lb` : ''}`
              ).join(', ')}</li>
            ))}
          </ul>
        ) : <p className="sub">No sets were marked done, so there's nothing to submit.</p>}

        {submitted ? (
          <p className="ok">Submitted — {submitted.rows} sets are in the Health Log.</p>
        ) : (
          <>
            {submitError && <p className="err">Submit failed: {submitError}. Your entries are still here — try again.</p>}
            {doneList.length > 0 && (
              <button className="next" disabled={submitting} onClick={submit}>
                {submitting ? 'Submitting…' : 'Submit to Health Log'}
              </button>
            )}
          </>
        )}
        <div className="navrow">
          <button className="navbtn" onClick={() => { setFinished(false); go(workout.steps.length - 1); }}>← Back to last exercise</button>
          <button className="navbtn" onClick={() => { setWorkout(null); setSaved(loadSave()); }}>Workouts</button>
        </div>
      </div>
    );
  }

  const lift = isLiftStep(step);
  return (
    <div className="wrap">
      <div className="top">
        <span>{workout.name}</span>
        <span>Step {stepIdx + 1} of {workout.steps.length}</span>
      </div>
      <div className="bar"><div style={{ width: `${((stepIdx + 1) / workout.steps.length) * 100}%` }} /></div>

      <div className="card">
        <h2>{step.name}</h2>
        <p className="target">{step.target || `${cur?.setCount ?? step.sets} sets × ${step.reps}${step.metric === 'time' ? ' s' : ' reps'}${step.per_side ? ' per side' : ''}${step.default_weight ? ` · ${step.default_weight} lb` : ''}`}</p>
        <p className="cue">{step.cue}</p>

        {showImg && <img className="form" src={step.image} alt={`${step.name} form`} />}
        <button className="showme" onClick={() => setShowImg(!showImg)}>
          {showImg ? 'Hide image' : 'Show me'}
        </button>

        {lift && cur && (
          <>
            <div className="setsedit">
              <span>Sets</span>
              <span className="stepper">
                <button onClick={() => changeSetCount(-1)}>−</button>
                <span className="val">{cur.setCount}</span>
                <button onClick={() => changeSetCount(1)}>+</button>
              </span>
            </div>
            {cur.rows.map((r) => (
              <div key={r.key} className={`setrow ${cur.done[r.key] ? 'isdone' : ''}`}>
                <span className="setlabel">{r.label}</span>
                <span className="stepper">
                  <button onClick={() => setRow(r.key, 'value', Math.max(0, (Number(r.value) || 0) - 1))}>−</button>
                  <input
                    className="val valinput"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={r.value}
                    aria-label={`${r.label} ${step.metric === 'time' ? 'seconds' : 'reps'}`}
                    onChange={(e) => setRow(r.key, 'value',
                      e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0))}
                    onBlur={(e) => { if (e.target.value === '') setRow(r.key, 'value', 0); }}
                  />
                  {step.metric === 'time' && <span className="unit">s</span>}
                  <button onClick={() => setRow(r.key, 'value', (Number(r.value) || 0) + 1)}>+</button>
                </span>
                {step.metric === 'time' && (
                  <TimerButton onStop={(secs) => { setRow(r.key, 'value', secs); patchCur({ done: { ...cur.done, [r.key]: true } }); }} />
                )}
                {step.metric === 'weight' && (
                  <span className="stepper">
                    <button onClick={() => setRow(r.key, 'weight', Math.max(0, r.weight - 5))}>−</button>
                    <span className="val">{r.weight} lb</span>
                    <button onClick={() => setRow(r.key, 'weight', r.weight + 5)}>+</button>
                  </span>
                )}
                <button className="check" onClick={() => patchCur({ done: { ...cur.done, [r.key]: !cur.done[r.key] } })}>✓</button>
              </div>
            ))}
          </>
        )}

        <div className="navrow">
          <button className="navbtn" disabled={stepIdx === 0} onClick={() => go(stepIdx - 1)}>← Previous</button>
          {stepIdx + 1 < workout.steps.length ? (
            <button className="navbtn primary" onClick={() => go(stepIdx + 1)}>Next →</button>
          ) : (
            <button className="navbtn primary" onClick={() => setFinished(true)}>Finish →</button>
          )}
        </div>
      </div>
    </div>
  );
}
