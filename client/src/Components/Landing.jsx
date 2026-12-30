import { Navigate, useOutletContext } from 'react-router-dom';
import Auth from '../lib/auth';
import './Landing.css';

export default function Landing() {
  const { openAccount } = useOutletContext();
  if (Auth.loggedIn()) return <Navigate to="/lists" replace />;
  return <div className="landing">
    <section className="landing-hero" aria-labelledby="welcome-title">
      <div>
        <p className="landing-kicker">A LITTLE ORDER. A LOT MORE CLARITY.</p>
        <h1 id="welcome-title">Your things,<br /><em>in order.</em></h1>
        <p className="landing-intro">Know what you have, where it belongs, and what you have on hand.</p>
        <div className="landing-actions"><button className="landing-primary" onClick={() => openAccount('signup')}>Get started <span aria-hidden="true">↗</span></button><button onClick={() => openAccount('login')}>Sign in</button></div>
        <p className="landing-caption">From the kitchen cupboard to the workshop shelf.</p>
      </div>
      <section className="landing-preview" aria-label="Sample inventory preview">
        <div className="preview-heading"><span className="preview-mark" aria-hidden="true">✳</span><div><strong>A place for everything</strong><p>Sample inventory</p></div></div>
        <div className="preview-tags"><span>Workshop</span><span>Kitchen</span><span>Everyday essentials</span></div>
        <div className="preview-row"><span className="preview-icon" aria-hidden="true">◈</span><div><strong>Wood screws</strong><small>Workshop · Shelf A</small></div><b>24 pcs</b></div>
        <div className="preview-row"><span className="preview-icon" aria-hidden="true">◉</span><div><strong>Coffee beans</strong><small>Kitchen · Pantry</small></div><b>0.5 kg</b></div>
        <div className="preview-row"><span className="preview-icon" aria-hidden="true">▤</span><div><strong>Notebooks</strong><small>Office · Desk drawer</small></div><b>3 pcs</b></div>
        <p className="preview-footer">Less searching. More getting on with your day.</p>
      </section>
    </section>
    <section className="landing-benefits" aria-label="What you can do with ListBuddy">
      {[['01', 'Make room for clarity', 'Group your things into categories that make sense to you.'], ['02', 'Know what’s where', 'Track quantities across locations, right down to the last fraction.'], ['03', 'Keep everyone in the loop', 'Share inventory with others and choose who can view or edit.']].map(([number, title, text]) => <article key={number}><span>{number}</span><h2>{title}</h2><p>{text}</p></article>)}
    </section>
    <section className="landing-invitation"><div><h2>A calmer way to keep track.</h2><p>Start with a few things. Find your own kind of order.</p></div><button className="landing-primary" onClick={() => openAccount('signup')}>Create your account</button></section>
    <footer className="landing-footer"><strong>ListBuddy</strong><span>Your things, in order.</span></footer>
  </div>;
}
