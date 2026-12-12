import { useState } from "react";
import { Link } from "react-router-dom";
import { calculateEmi } from "../utils/tools.js";
import { formatPriceInr } from "../utils/format.js";

export function GuidesPage() {
  const [principal, setPrincipal] = useState(30000);
  const [rate, setRate] = useState(14);
  const [months, setMonths] = useState(12);
  let emi = 0;
  let total = 0;
  try {
    emi = calculateEmi(principal, rate, months);
    total = emi * months;
  } catch {
    emi = 0;
    total = 0;
  }
  return (
    <div className="container page-section" style={{ display: "grid", gap: 24 }}>
      <div className="section-head">
        <div>
          <h1>Smartphone Buying Guides &amp; India FAQ</h1>
          <p>Practical guidance on 5G bands in India, display panels, software updates, and pricing transparency.</p>
        </div>
      </div>

      <div className="bento-grid">
        <article className="bento-tile">
          <strong>Understanding 5G in India</strong>
          <span>Look for verified bands like n78 (3500 MHz), n77, n28 (700 MHz), n1, and n41 for Airtel &amp; Jio 5G SA/NSA coverage. MOBIQUENZA separates 4G-only phones from verified 5G models.</span>
          <Link to="/phones?network5g=true" className="btn btn-secondary" style={{ marginTop: 8 }}>Browse verified 5G phones</Link>
        </article>

        <article className="bento-tile">
          <strong>AMOLED vs. LCD Displays</strong>
          <span>AMOLED/OLED panels deliver deep blacks and high contrast, while quality IPS LCDs remain reliable on budget phones without PWM flicker concerns for sensitive eyes.</span>
          <Link to="/phones?displayTech=amoled" className="btn btn-secondary" style={{ marginTop: 8 }}>Browse AMOLED phones</Link>
        </article>

        <article className="bento-tile">
          <strong>Historical vs. Live Retailer Prices</strong>
          <span>MOBIQUENZA labels every price by source type (Official Launch Price vs. Historical Catalogue Price). Always confirm live stock, bank offers, and EMI terms on the retailer page.</span>
          <Link to="/phones?sort=price_asc" className="btn btn-secondary" style={{ marginTop: 8 }}>Sort by listed price</Link>
        </article>

        <article className="bento-tile">
          <strong>Should You Upgrade?</strong>
          <span>Yearly incremental updates often offer small gains. Use our Upgrade Advisor to check real RAM, storage, battery, charging, and OS lifecycle differences before spending.</span>
          <Link to="/upgrade-advisor" className="btn btn-secondary" style={{ marginTop: 8 }}>Open Upgrade Advisor</Link>
        </article>
      </div>

      <section className="surface-card">
        <h2 style={{ marginTop: 0 }}>EMI Estimator (Illustrative Estimate Only)</h2>
        <p style={{ margin: "0 0 14px", color: "var(--text-secondary)", fontSize: 13.5 }}>
          Calculate estimated monthly installments. This is a mathematical estimate, not a lender offer; bank processing fees and GST are not included.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 14 }}>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Phone Price (INR)</span>
            <input className="input" type="number" min={1000} value={principal} onChange={(e) => setPrincipal(Number(e.target.value) || 0)} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Annual Interest Rate (%)</span>
            <input className="input" type="number" min={0} max={40} step={0.5} value={rate} onChange={(e) => setRate(Number(e.target.value) || 0)} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Tenure (Months)</span>
            <select className="select" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              {[3, 6, 9, 12, 18, 24].map((m) => (
                <option key={m} value={m}>{m} months</option>
              ))}
            </select>
          </label>
        </div>
        <div className="bento-grid">
          <div className="bento-tile"><strong>Estimated Monthly EMI</strong><span className="tabular">{emi > 0 ? formatPriceInr(Math.round(emi)) : "—"}</span></div>
          <div className="bento-tile"><strong>Total Interest</strong><span className="tabular">{total > 0 ? formatPriceInr(Math.round(total - principal)) : "—"}</span></div>
          <div className="bento-tile"><strong>Total Repayment</strong><span className="tabular">{total > 0 ? formatPriceInr(Math.round(total)) : "—"}</span></div>
        </div>
      </section>

      <section className="surface-card">
        <h2 style={{ marginTop: 0 }}>Frequently Asked Questions</h2>
        <div style={{ display: "grid", gap: 14 }}>
          <div>
            <strong>Are prices on MOBIQUENZA guaranteed live store quotes?</strong>
            <p style={{ margin: "4px 0 0", color: "var(--text-secondary)", fontSize: 13.5 }}>
              No. Unless explicitly marked as a verified live retailer offer with a timestamp, prices are source-backed historical or launch reference prices.
            </p>
          </div>
          <div>
            <strong>Why are discontinued phones still listed?</strong>
            <p style={{ margin: "4px 0 0", color: "var(--text-secondary)", fontSize: 13.5 }}>
              Keeping historical 2022–2026 models lets you compare your current phone against new releases in the Upgrade Advisor and check refurbished or accessory compatibility.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
