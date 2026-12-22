'use client';
import { startTransition, useActionState, useRef, useState } from 'react';
import { Icon } from '@/components/icons';

export type Answer = { error?: string; done?: string } | void;
export type Act = (previous: Answer, data: FormData) => Promise<Answer>;

/** A form that keeps what was typed when something is wrong, and says what to fix. */
export function Form({ action, children, className = 'stack' }: { action: Act; children: React.ReactNode; className?: string }) {
  const [answer, run, busy] = useActionState(action, undefined);
  return (
    <form
      className={className}
      onSubmit={(e) => {
        // Sent by hand, because React empties the form after every action, even a refused one.
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(data));
      }}
    >
      <fieldset disabled={busy} style={{ display: 'contents', border: 0 }}>{children}</fieldset>
      <p role="status" className={`say ${answer?.error ? 'bad' : ''}`} hidden={!answer?.error && !answer?.done}>{answer?.error ?? answer?.done}</p>
    </form>
  );
}

/** A button that asks once more before doing something that moves money or cannot be undone. */
export function Sure({ ask, children, className = 'btn' }: { ask: string; children: React.ReactNode; className?: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className={className} onClick={() => setAsking(true)}>{children}</button>;
  return (
    <span className="acts">
      <button autoFocus className="btn strong">{ask}</button>
      <button type="button" className="btn soft" onClick={() => setAsking(false)}>No</button>
    </span>
  );
}

/** Picks a photo and makes it small before it is sent, so it works on a weak network. */
export function PhotoInput({ current }: { current?: string | null }) {
  const [shown, setShown] = useState(current ?? '');
  const [problem, setProblem] = useState('');
  const small = useRef<HTMLInputElement>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setProblem('');
    try {
      const picture = await createImageBitmap(file);
      const scale = Math.min(1, 900 / Math.max(picture.width, picture.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      const pen = canvas.getContext('2d')!;
      pen.fillStyle = '#fff'; // Cut-out pictures would turn black otherwise.
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', 0.82);
      small.current!.value = url;
      setShown(url);
    } catch {
      setProblem('That file is not a picture we can open. Try another one.');
    }
  };

  return (
    <div>
      <label className="photo-in">
        {shown ? <img src={shown} alt="The photo buyers will see" /> : <span><Icon name="cam" size={30} />Add a photo</span>}
        <input type="file" accept="image/*" aria-label="Photo" onChange={(e) => pick(e.target.files?.[0])} />
      </label>
      <input type="hidden" name="photo" ref={small} />
      {problem && <p className="say bad" role="alert">{problem}</p>}
    </div>
  );
}
