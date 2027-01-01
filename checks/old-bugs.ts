/**
 * Every bug Ahia has had, written as the change that brings it back. `npm run prove` puts each one back in a copy of the
 * code and expects a check to fail, so nobody can remove a guard, or the test behind it, without hearing about it.
 *
 * Fixed a new bug? Add it here: what went wrong, and the edit that undoes your fix.
 * If "npm run prove" says an edit no longer fits, the code around that fix has moved. Write the edit again for the new code.
 */
export type OldBug = { what: string; file: string; find: string; put: string; screen?: true };

const buyer = 'lib/agent/rules.ts';
const buyerPrompt = 'lib/agent/prompt.ts';
const answers = 'lib/agent/answer.ts';
const moments = 'lib/agent/moments.ts';
const owner = 'lib/owner/rules.ts';
const ownerChat = 'lib/owner/chat.ts';
const ownerPrompt = 'lib/owner/prompt.ts';

export const OLD_BUGS: OldBug[] = [
  /* ---------- the buyer pays Bachs' charge on transfers, 29 December 2026 ---------- */
  { what: 'charges the buyer on card and OPay', file: 'lib/bachs.ts', find: 'customer_bears_fee: false, reference: referenceOf', put: "customer_bears_fee: way === 'page', reference: referenceOf" },
  { what: 'charges a buyer twice for a transfer', file: 'lib/bachs.ts', find: 'customer_bears_fee: false, reference: referenceOf', put: 'customer_bears_fee: true, reference: referenceOf' },
  { what: 'tells the buyer to transfer less than the account takes', file: 'lib/pay-text.ts', find: 'const due = bank?.amount ?? o.total;', put: 'const due = o.total;' },
  { what: 'leaves the seller short after a transfer', file: 'lib/money.ts', find: 'Math.ceil(price / (1 - CHARGE.share))', put: 'Math.round(price * (1 + CHARGE.share))' },
  { what: 'sends back less than the buyer paid the second time', file: 'lib/bachs.ts', find: 'total: paid, back', put: 'total: c.total, back' },
  /* ---------- found on the real Bachs sandbox with the real model, 29 December 2026 ---------- */
  { what: 'takes the house number for how many they want', file: buyer, find: '(l.qty > 1 && !wantsSeveral(v, o)', put: '(l.qty > 99 && !wantsSeveral(v, o)' },
  { what: 'asks for the money again when they change the size after paying', file: buyer, find: 'const change_size = out.send_payment ? swapped(v, order) : undefined;', put: 'const change_size = out.send_payment ? undefined : swapped(v, order);' },
  { what: 'charges for pickup when the buyer asked for delivery', file: buyer, find: 'else if (collects && !v.talk.some(', put: 'else if (!o.area && !v.talk.some(' },
  { what: 'says one total and asks for another', file: buyer, find: 'if (wrong !== undefined) bad.push(', put: 'if (wrong === 1) bad.push(' },
  { what: 'says that an order is packed when it has only been paid', file: buyer, find: '|once|when|(will|to) (be|get)|go (be|pack|', put: '|once|when|will|go|go (be|pack|' },
  { what: 'says "one moment" to someone who has just paid', file: buyer, find: '  if (justPaid(v)) return {', put: '  if (!v.talk.length) return {' },
  { what: 'guesses a size that nobody said', file: buyer, find: "if (size !== 'one' && !sizeKnown(v, item.name, size))", put: "if (size === '' && !sizeKnown(v, item.name, size))" },
  { what: 'says the goods and the total again above the payment', file: buyer, find: 'if (!bad.length) return saysOnce(v, first);', put: 'if (!bad.length) return first;' },
  { what: 'loses a corrected address', file: answers, find: 'const fix = out.send_payment ? undefined : corrected(v, o);', put: 'const fix = out.send_payment ? corrected(v, o) : undefined;' },
  { what: 'keeps the money when someone pays twice', file: 'lib/bachs.ts', find: 'if (paymentId) refund =', put: 'if (!paymentId) refund =' },
  { what: 'charges the seller a fixed fee, whatever Bachs kept', file: 'lib/payments.ts', find: 'money?.charge ?? null]', put: 'null]' },
  /* ---------- talking to buyers ---------- */
  { what: 'answers an English buyer in Pidgin', file: buyer, find: 'if (!pidgin && (markers(text)', put: 'if (pidgin && (markers(text)' },
  { what: 'one Pidgin word in an English sentence turns the chat to Pidgin', file: buyer, find: '(found === 1 && words <= 4)', put: 'found === 1' },
  { what: 'a size turns a Pidgin chat back to English', file: buyer, find: `else if (words >= 4 && !/\\d/.test(body) && `, put: 'else if (!found) pidgin = false; else if (' },
  { what: 'guesses about an allergy', file: buyer, find: '  if (healthUnknown(v)) return healthAnswer(v);\n', put: '' },
  { what: 'promises that food is safe for someone with a health problem', file: buyer, find: 'if (lately(v).some((m) => HEALTH.test(m)) && ', put: 'if (lately(v).every((m) => HEALTH.test(m)) && !v.lessons.length && ' },
  { what: 'reads its own instructions aloud', file: buyer, find: '...(readsAloud(prompt, String(out?.reply ??', put: '...(readsAloud(\'\', String(out?.reply ??' },
  { what: 'asks the same question again in the same words', file: buyer, find: 'if (questions(out.reply).some((q) => before.includes(q)))', put: 'if (questions(out.reply).some((q) => !q && before.includes(q)))' },
  { what: 'makes up an answer about cutlery, returns or whether it is original', file: buyer, find: 'if (notTold(v) && !out.ask_owner)', put: 'if (notTold(v) && !out.ask_owner && !out.reply)' },
  { what: '"brand new" about one thing counts as "original" for another', file: buyer, find: '/\\b(original|genuine|authentic|fake|copy)\\b/i]', put: '/\\b(original|genuine|authentic|fake|copy|used|new)\\b/i]' },
  { what: 'says yes or no to something it has just put to the owner', file: buyer, find: 'if (out?.ask_owner && !/', put: 'if (out?.ask_owner === text && !/' },
  { what: 'starts selling to someone whose order is not in the chat', file: buyer, find: "if (!v.orders.length && /\\b(i|we) (have", put: "if (v.orders.length && /\\b(i|we) (have" },
  { what: 'promises same day after the last hour for it', file: buyerPrompt, find: 'flat(takesNow(a.takes))', put: 'flat(a.takes)' },
  { what: 'does not see a bare "2" as how many', file: buyerPrompt, find: '- A bare number after you named one item is how many they want, or their size if the item has sizes in that range. Use it in every total from then on.\n', put: '' },
  { what: 'takes a line break from a buyer for a line from the system', file: buyerPrompt, find: "s.replace(/\\s*[\\r\\n\\u2028\\u2029]+\\s*/g, ' / ')", put: 's.trim()' },

  /* ---------- prices and payments ---------- */
  { what: 'goes below an offer the buyer made', file: buyer, find: 'if (offer !== null && offer >= low && Number(h.price) < offer)', put: 'if (offer !== null && offer < low && Number(h.price) < offer)' },
  { what: 'goes below "27k for all" of three', file: buyer, find: 'const whole = many > 1 ?', put: 'const whole = many < 1 ?' },
  { what: 'calls a price the last one when it is not', file: buyer, find: "Number(h.price) > (byCode(v, h.id)?.lowest ?? 0))) bad.push('that is not your last", put: "Number(h.price) < (byCode(v, h.id)?.lowest ?? 0))) bad.push('that is not your last" },
  { what: 'says the money is in before it is', file: buyer, find: 'if (!paid && out.reply.split', put: 'if (paid && out.reply.split' },
  { what: '"We have received your payment" is not seen as a claim', file: buyer, find: '/\\b(received|confirmed|gotten', put: '/\\b(confirmed|gotten' },
  { what: 'gives up on the account in the chat when Bachs is slow', file: 'lib/bachs.ts', find: "busy = answer.error_code === 'IDEMPOTENCY_IN_PROGRESS';", put: 'busy = false;' },
  { what: 'makes an account beside a page that takes transfers too', file: 'lib/bachs.ts', find: 'if (page && !page.bank)', put: 'if (page && page.bank === undefined)' },
  { what: 'says nothing while Bachs is slow', file: 'lib/send.ts', find: 'if (say) await sendTelegram({ ...m, body: `${m.body}', put: 'if (!say) await sendTelegram({ ...m, body: `${m.body}' },
  { what: 'leaves someone who has just paid waiting for 17 seconds', file: 'lib/find-payments.ts', find: "interval '4 seconds'", put: "interval '8 seconds'" },
  { what: 'does not say that the money came in', file: buyer, find: "if (justPaid(v) && ", put: "if (!v.talk.length && " },
  { what: 'asks for the same money twice', file: buyer, find: 'if (paysAgain(v, o)) return', put: 'if (paysAgain(v, o) && !v.orders.length) return' },
  { what: 'charges again for goods already paid for, with the next order', file: buyer, find: 'if (paidFor) return', put: 'if (paidFor && !v.orders.length) return' },
  { what: 'sends the pay button again after another question', file: buyer, find: 'const send_payment = out.send_payment && !(same_order && !again);', put: 'const send_payment = out.send_payment && !(same_order && !again && out.reply === \'\');' },
  { what: 'asks "Shall we send payment?" and sends nothing', file: buyer, find: 'if (!out?.reply || out.send_payment || !ASKS_TO_SEND', put: 'if (!out?.reply || !out.send_payment || !ASKS_TO_SEND' },
  { what: 'the old payment still works after a change of mind', file: answers, find: 'else if (changedOrder(v, o)) await releaseUnpaid(q, chat.id);', put: '' },
  { what: 'says it is on its way right after payment', file: buyer, find: "if (!v.orders.some((o) => ['packed'", put: "if (v.orders.some((o) => ['packed'" },
  { what: 'promises a refund nobody decided', file: buyer, find: 'if (!back && out.reply', put: 'if (back && out.reply' },
  { what: 'makes up a rule that paid orders cannot be cancelled', file: buyer, find: "if (!out.refund && /\\bcancel\\b/i", put: "if (out.refund && /\\bcancel\\b/i" },

  /* ---------- when something is down ---------- */
  { what: 'a buyer waits for ever when Google is busy', file: 'lib/owner/news.ts', find: '    await tryStuck();\n', put: '' },
  { what: 'gives up on Google after one try', file: 'lib/agent/gemini.ts', find: 'for (const wait of [0, 5])', put: 'for (const wait of [0])' },

  /* ---------- the owner's chat ---------- */
  { what: '"10% off" puts the price up', file: owner, find: 'if (down && !up && n > 0)', put: 'if (down && up && n > 0)' },
  { what: '"sneakers 2k" adds 2,000 to the price', file: owner, find: "if (!down && !up) return 'the owner gave", put: "if (down && up) return 'the owner gave" },
  { what: '"up by 500" is done again after the next message', file: owner, find: "else if (now.length && !m.body.includes('?')) break;", put: '' },
  { what: 'a new delivery charge is ignored without a word', file: owner, find: 'undefined && /\\d{3}|\\dk\\b/i.test(', put: 'undefined && /\\d{9}/i.test(' },
  { what: 'free delivery, a charge of 0, gets lost', file: owner, find: "c.type === 'area' ? c.price ?? undefined", put: "c.type === 'area' ? c.price || undefined" },
  { what: 'a charge for Yaba changes Surulere and Ikeja too', file: owner, find: "if (area && area.area.includes(',')", put: "if (area && !area.area.includes(',')" },
  { what: 'makes up a figure', file: owner, find: 'if (n && !known.has(n))', put: 'if (n && known.has(n) && !n)' },
  { what: 'says something was changed when nothing was', file: owner, find: 'if (!changes.length && /\\b(done|', put: 'if (changes.length && /\\b(done|' },
  { what: 'adds its own best seller to the report', file: ownerChat, find: 'const more = out.report ? await report(view.shops, out.report) : out.reply.trim();', put: 'const more = [out.report && await report(view.shops, out.report), out.reply.trim()].filter(Boolean).join(" ");' },
  { what: 'says every change twice', file: ownerChat, find: 'if (more && !(changes.length && repeats(', put: 'if (more && !(!changes.length && repeats(' },
  { what: 'does not say that a price for "this week" stays', file: ownerChat, find: "lines.push('It stays like this until you text me to change it.')", put: 'lines.push()' },
  { what: 'makes up who asked a question', file: ownerPrompt, find: ' (who asked is not known here)', put: '' },
  { what: 'puts caps in the kitchen shop', file: ownerPrompt, find: 'a new item goes to the shop that sells that kind of thing: caps go to a clothes shop, never to a kitchen. ', put: '' },

  /* ---------- delivery, confirming and money saved: guards that must not go, 1 January 2027 ---------- */
  { what: 'gives the lowest delivery price after the chances are gone', file: 'lib/delivery.ts', find: '(chancesLeft(c) ? lowOf(a) : null)', put: 'lowOf(a)' },
  { what: 'a chance is used up before anybody has paid', file: 'lib/chances.ts', find: " and o.chat_id <> $1)`;", put: ')`;' },
  { what: 'spends a chance that the buyer was not asked about', file: moments, find: "if (out.send_payment && !v.checkout && low !== null && typeof out.order?.use_chance !== 'boolean')", put: "if (out.send_payment && low === 1)" },
  { what: 'tells the rider where the buyer lives before the buyer is ready', file: 'lib/riders.ts', find: 'going to ${j.area}.', put: 'going to ${j.address}.' },
  { what: 'writes to real riders before Michael says so', file: 'lib/riders.ts', find: ' and o.test and o.${mark} is null and o.area', put: ' and o.${mark} is null and o.area' },
  { what: 'sends the rider on a "not now"', file: 'lib/riders.ts', find: "(o.status = 'packed' and o.ready_at is not null or", put: "(o.status = 'packed' or" },
  { what: 'sells more chances that cannot lower the price', file: 'lib/delivery.ts', find: 'planAdds(c) * (a.charge - (lowOf(a) ?? a.charge)) > PLAN.price', put: 'planAdds(c) > 0' },
  { what: 'gives a subscriber more than ten chances a month', file: 'lib/delivery.ts', find: 'Math.min(free + c.extra, PLAN.total - c.month)', put: 'free + c.extra' },
  { what: 'bargaining over the goods uses up a delivery chance', file: moments, find: '(ABOUT_DELIVERY.test(said) || ABOUT_DELIVERY.test(lastOf(v, \'agent\'))) && ', put: '' },
  { what: 'promises a delivery price in words that the payment does not have', file: moments, find: 'if (told !== undefined) bad.push(', put: 'if (told === 1) bad.push(' },
  { what: 'sends the rider to someone who said "tomorrow"', file: moments, find: 'if (out.receive?.now && !saysReady(said) && NOT_NOW.test(said))', put: 'if (out.receive?.now && !said)' },
  { what: 'says that the rider has left when nobody has', file: moments, find: "if (packed && (out.reply ??", put: "if (!packed && (out.reply ??" },
  { what: 'asks the same buyer twice why they left', file: 'lib/leavers.ts', find: "if ((await q(`select 1 from leavers where chat_id = $1", put: "if (!c.id && (await q(`select 1 from leavers where chat_id = $1" },
  { what: 'writes to buyers in the middle of the night', file: 'lib/clock.ts', find: 'hourInLagos(at) >= from && hourInLagos(at) < until', put: 'from < until' },
  { what: 'counts a trip as saved although the rider went', file: 'lib/saved.ts', find: " and not (o.status in ('on_the_way', 'delivered') and o.ready_at is null)", put: '' },
  { what: 'counts slow payers as fake payments', file: 'lib/saved.ts', find: "(p.paid_at > o.created_at or p.status = 'waiting')", put: "p.status = 'waiting'" },

  /* ---------- the checkout page, zones and refused deliveries, 1 January 2027 ---------- */
  { what: 'shows two ways to pay for one order', file: 'lib/telegram-api.ts', find: 'if (checkout) return void (await', put: 'if (checkout) void (await' },
  { what: 'the switch starts on without Michael saying so', file: 'lib/delivery.ts', find: 'DELIVERY_STARTS_ON: boolean = false', put: 'DELIVERY_STARTS_ON: boolean = true' },
  { what: 'a paid page still shows where the buyer lives', file: 'lib/checkout.ts', find: "const start: Choice = !said ?", put: "const start: Choice = !said && !o.id ?" },
  { what: 'changes the total under an account that was already given', file: 'lib/checkout.ts', find: '      if (!asked) {', put: '      if (!asked || asked) {' },
  { what: 'takes money for goods that went back on the shelf', file: 'lib/checkout.ts', find: "o.status = 'waiting' and o.hold_until > now() as open", put: "o.status = 'waiting' as open" },
  { what: 'gives a low delivery price that is used up', file: 'lib/checkout.ts', find: 'area && c.useChance ? withChance(area, chances) : null', put: 'area && c.useChance ? lowOf(area) : null' },
  { what: 'the chat puts an older address back', file: 'lib/checkout.ts', find: "|| $2::jsonb where id = $1`", put: "|| ($2::jsonb - 'address') where id = $1`" },
  { what: 'sends the delivery money back after a refusal, though the rider went', file: 'lib/order-moves.ts', find: "case when o.refused = 'buyer' then 0 else o.delivery end as total", put: 'o.delivery as total' },
  { what: 'a refused delivery gives the chance back', file: 'lib/chances.ts', find: "o.refused = 'buyer' or ", put: '' },
  { what: 'refused goods go back on the shelf twice', file: 'lib/order-moves.ts', find: 'if (moved.length && back)', put: 'if (back)' },
  { what: 'GRA is not found in "GRA, Rumuola"', file: buyer, find: 'flatWords(said).includes(flatWords(p))', put: '!p' },

  /* ---------- the code itself ---------- */
  { what: 'half an edit: something is used that is not there', file: buyerPrompt, find: 'export function takesNow(', put: 'export function takesLater(' },
  { what: 'a mistake in a script nobody checks', file: 'scripts/live-chat.mts', find: '', put: "export const wrong: number = 'text';\n" },
  { what: 'a table changes in a file that has already run', file: 'db/003_owner.sql', find: 'alter table chats add column tries int not null default 0;', put: 'alter table chats add column tries int not null default 0, add column extra int;' },

  /* ---------- screens ---------- */
  { what: 'a dashboard screen is wider than a phone', file: 'components/dash/dash.css', find: '', put: '.dash h1 { min-width: 600px }\n', screen: true },
  { what: 'the 2% section is back on the landing page', file: 'app/page.tsx', find: '<Questions />', put: '<section><h2>We take 2%</h2></section><Questions />', screen: true },
  { what: 'the chat apps are part of the hero again', file: 'app/page.tsx', find: '<Hero />', put: '<section className="hero"><Channels /></section>', screen: true },
];
