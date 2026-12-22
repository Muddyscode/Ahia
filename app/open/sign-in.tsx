'use client';
import { useState, useTransition } from 'react';
import { Icon } from '@/components/icons';
import { askForCode, enterCode } from './actions';

export function SignIn() {
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [testCode, setTestCode] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, start] = useTransition();

  const ask = () => start(async () => {
    const r = await askForCode(phone);
    setError(r.error ?? '');
    if (r.phone && !r.error) {
      setSentTo(r.phone);
      setTestCode(r.code ?? '');
    }
  });
  const enter = () => start(async () => setError((await enterCode(sentTo, code))?.error ?? ''));

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); (sentTo ? enter : ask)(); }}>
      {sentTo ? (
        <>
          <p className="lead-in">Six numbers for {sentTo}.</p>
          {testCode && <p className="card">This is a test version, so nothing was sent. Your code is <b>{testCode}</b>.</p>}
          <label className="field">The code
            <input className="code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        </>
      ) : (
        <>
          <p className="lead-in">A few small steps, about ten minutes. Stop whenever you like, we keep your place.</p>
          <label className="field">Your phone number
            <input type="tel" autoComplete="tel" placeholder="0803 555 0142" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <span className="muted">Already have a shop? The same number brings you back in.</span>
          </label>
        </>
      )}
      {error && <p className="say bad" role="alert">{error}</p>}
      <div className="acts">
        {sentTo && <button type="button" className="btn soft" onClick={() => { setSentTo(''); setCode(''); setError(''); }}>Back</button>}
        <button className="btn go" disabled={busy}>{sentTo ? 'Continue' : 'Send the code'} <Icon name="arrow" /></button>
      </div>
    </form>
  );
}
