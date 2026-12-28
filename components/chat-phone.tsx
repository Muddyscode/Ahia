'use client';
import { useEffect, useState } from 'react';
import type { Chat, Line, Note } from '@/lib/chats';
import { lessMotion } from '@/lib/motion';
import { GOODS, stillOf } from '@/lib/goods';
import { Icon } from './icons';
import './phone.css';

type Playback = { shown: number; typing: boolean; paid: boolean; notes: Note[] };
const EMPTY: Playback = { shown: 0, typing: false, paid: false, notes: [] };

/** Plays a chat message by message while `on` is true. Turning it off clears it. */
export function useChat(chat: Chat, on: boolean): Playback {
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    setState(EMPTY);
    if (!on) return;
    if (lessMotion()) {
      setState({ shown: chat.lines.length, typing: false, paid: true, notes: chat.lines.flatMap((l) => l.notes ?? []) });
      return;
    }
    let stop = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const set = (change: Partial<Playback>) => setState((s) => ({ ...s, ...change }));
    void (async () => {
      for (const [i, line] of chat.lines.entries()) {
        if (line.who === 'shop') {
          set({ typing: true });
          await wait(560 + line.text.length * 8);
        } else await wait(i ? 900 : 350);
        if (stop) return;
        set({ typing: false, shown: i + 1 });
        if (line.who === 'pay') {
          await wait(1300);
          if (stop) return;
          set({ paid: true });
        }
        for (const note of line.notes ?? []) {
          await wait(380);
          if (stop) return;
          setState((s) => ({ ...s, notes: [...s.notes, note] }));
        }
        await wait(520);
        if (stop) return;
      }
    })();
    return () => {
      stop = true;
    };
  }, [chat, on]);

  return state;
}

function Bubble({ line, paid }: { line: Line; paid: boolean }) {
  switch (line.who) {
    case 'picture':
      return (
        <div className="m pic">
          <img src={stillOf(line.goods)} alt={GOODS[line.goods].name} />
        </div>
      );
    case 'pay':
      return (
        <div className={`m pay ${paid ? 'paid' : ''}`}>
          <div>One price, nothing added</div>
          <div className="big">{line.amount}</div>
          <div className="state">{paid ? <><Icon name="tick" />Paid</> : 'Pay now'}</div>
        </div>
      );
    case 'comment':
      return (
        <div className="m buyer comment">
          <small>Comment on your post</small>
          {line.text}
        </div>
      );
    default:
      return <div className={`m ${line.who}`}>{line.text}</div>;
  }
}

export function ChatPhone({ chat, play }: { chat: Chat; play: Playback }) {
  return (
    <div className="phone">
      <div className={`screen ${chat.app}`}>
        <div className="status"><span>23:41</span><span>5G</span></div>
        <div className="head">
          <div className="av">{chat.shop[0]}</div>
          <div><b>{chat.shop}</b><small>Always here</small></div>
        </div>
        <div className="log">
          {chat.lines.slice(0, play.shown).map((line, i) => <Bubble key={i} line={line} paid={play.paid} />)}
          {play.typing && <div className="m dots"><i /><i /><i /></div>}
        </div>
        <div className="typebox">Message</div>
      </div>
      <img className="frame" src="/img/phone-frame.webp" alt="" />
    </div>
  );
}
