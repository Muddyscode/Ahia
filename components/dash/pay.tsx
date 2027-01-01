'use client';
import { useState } from 'react';
import { payPractice } from '@/app/dashboard/actions';
import { Form } from '@/components/ui/form';
import { checkoutText, otherWays, payText, type ToPay, type Ways } from '@/lib/pay-text';

/** What a buyer gets under the last message in their app: the order, the account, and the other ways to pay. */
export function Pay({ id, order, ways }: { id: string; order: ToPay; ways: Ways | null }) {
  const [copied, setCopied] = useState(false);
  const number = ways?.bank?.account_number;
  if (order.key) return <div className="to-pay"><p>{checkoutText(order)}</p><a className="btn small" href={`/checkout/${order.key}`} target="_blank" rel="noopener">Check out</a></div>;
  if (ways && !ways.bank && !ways.url) return <div className="to-pay"><p>Your payment details are coming, one moment.</p></div>;
  return (
    <div className="to-pay">
      <p>{payText(order, ways?.bank ?? null)}</p>
      {number && <button type="button" className="btn small" onClick={() => void navigator.clipboard.writeText(number).then(() => setCopied(true), () => undefined)}>{copied ? 'Copied' : 'Copy the account number'}</button>}
      {ways?.url && <a className="btn small soft" href={ways.url} target="_blank" rel="noopener">{otherWays(ways.bank, order.total)}</a>}
      {!ways && <Form action={payPractice}><input type="hidden" name="id" value={id} /><button className="btn small">{otherWays(null, order.total)}</button></Form>}
    </div>
  );
}
