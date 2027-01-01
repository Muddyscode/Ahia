import { Icon } from '@/components/icons';

const QUESTIONS = [
  ['Do my buyers need a new app?', 'No. They write to you where they already are, and pay from there.'],
  ['Do I have to change my WhatsApp number?', 'No. Your shop gets its own number for Ahia to answer. Your personal WhatsApp stays yours.'],
  ['What if Ahia does not know the answer?', 'It asks you quietly, answers the buyer, and remembers for next time. The buyer never hears “let me ask my boss”.'],
  ['Can I step into a chat myself?', 'Any time. Take over, say what you want to say, then hand it back.'],
  ['When does my money come?', 'The same day your buyer pays. If you would rather wait until the goods arrive, so new buyers trust you more, you can switch that on.'],
];

export function Questions() {
  return (
    <section className="wrap questions" id="questions">
      <h2>What sellers ask us</h2>
      <div>
        {QUESTIONS.map(([q, a]) => (
          <details name="questions" key={q}>
            <summary>{q}<Icon name="plus" /></summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
