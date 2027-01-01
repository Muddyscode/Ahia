export function Leaks() {
  return (
    <section className="wrap leaks">
      <h2>You already have buyers. <span className="soft-text">This is where the money goes.</span></h2>
      <ul>
        <li className="green">
          <h3>Nobody answered</h3>
          <div className="piece"><p className="said">You dey there?</p><small>7:14 PM</small><p className="said">I don buy am for another place</p><small>9:20 PM</small></div>
          <p>With Ahia, every buyer gets an answer.</p>
        </li>
        <li className="brick">
          <h3>The rider came back</h3>
          <div className="piece"><p className="slip"><span>Trip to Yaba<br />Nobody home</span><b>−₦2,500</b></p><p className="slip two"><span>Trip to Ajah<br />“I changed my mind”</span><b>−₦4,000</b></p></div>
          <p>Stop paying for wasted trips.</p>
        </li>
        <li className="ochre">
          <h3>The alert was fake</h3>
          <div className="piece"><p className="slip"><span>“I’ve sent it.<br />Check your alert”</span><b>₦25,000</b></p><p className="slip two"><span>In your account</span><b>₦0</b></p></div>
          <p>Stop losing goods to fake alerts.</p>
        </li>
      </ul>
    </section>
  );
}

export function Kept() {
  return (
    <section className="kept">
      <div className="wrap">
        <div className="shot"><img src="/img/seller.webp" alt="A shop owner tying up a parcel under the bulb in her lock-up shop" loading="lazy" /></div>
        <div className="words">
          <h2><strong>₦35,000</strong> would have gone this week. You kept it.</h2>
          <ul>
            <li><b>₦10,000</b><span>in wasted trips</span></li>
            <li><b>₦25,000</b><span>in lost goods</span></li>
          </ul>
        </div>
      </div>
    </section>
  );
}
