export function Leaks() {
  return (
    <section className="wrap leaks" id="losses">
      <h2>You already have buyers. <span className="soft-text">This is where the money goes.</span></h2>
      <ul>
        <li className="green">
          <h3>Nobody answered</h3>
          <div className="piece"><p className="said">You dey there?</p><small>7:14 PM</small><p className="said">I don buy am for another place</p><small>9:20 PM</small></div>
          <p>Ahia answers straight away, at any hour, in your buyer’s own language.</p>
        </li>
        <li className="brick">
          <h3>The rider came back</h3>
          <div className="piece"><p className="slip"><span>Trip to Yaba<br />Nobody home</span><b>−₦2,500</b></p><p className="slip two"><span>Trip to Ajah<br />“I changed my mind”</span><b>−₦4,000</b></p></div>
          <p>Ahia asks the buyer before the rider starts the bike. No answer, no trip.</p>
        </li>
        <li className="ochre">
          <h3>They went quiet</h3>
          <div className="piece"><p className="said dark">No wahala. What stopped you?</p><p className="why"><span>The price</span><span className="on">Delivery fee</span><span>I wasn’t sure</span></p></div>
          <p>Ahia asks one question, so you know what to change instead of guessing.</p>
        </li>
      </ul>
    </section>
  );
}

/** Only trips not wasted and goods not lost to fake payments count as money saved. Sales that came back stand apart. */
export function Kept() {
  return (
    <section className="kept">
      <div className="wrap">
        <div className="shot"><img src="/img/seller.webp" alt="A shop owner tying up a parcel under the bulb in her lock-up shop" loading="lazy" /></div>
        <div className="words">
          <h2><strong>₦35,000</strong> would have gone this week. You kept it.</h2>
          <ul>
            <li><b>₦10,000</b><span>3 trips that weren’t wasted</span></li>
            <li><b>₦25,000</b><span>1 fake payment caught, and the tote is still yours</span></li>
          </ul>
          <p>₦15,500 in sales also came back. That’s counted apart.</p>
        </div>
      </div>
    </section>
  );
}
