import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, AudioLines, BarChart3, Check, CheckCircle2, ChevronRight, CircleHelp, ClipboardCheck, FileText, Fingerprint, Layers3, Menu, MessageCircle, Play, ScanSearch, ShieldCheck, Sparkles, Upload, Workflow, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/authContext';

const capabilities = [
  { icon: FileText, title: 'Requirement Sources', text: 'Track where every important decision came from.' },
  { icon: Fingerprint, title: 'Open Decisions', text: 'Surface unconfirmed details before they become rework.' },
  { icon: Layers3, title: 'Change Tracker', text: 'Understand what changed, when it changed and why.' },
  { icon: MessageCircle, title: 'Questions for Client', text: 'Turn uncertainty into clear questions clients can answer.' },
];

const stages = [
  { number: '01', title: 'Capture', text: 'Bring scattered client requests together — chats, emails, documents and notes.', icon: Upload, tags: ['Messages', 'Documents', 'Voice notes'], tone: 'blue' },
  { number: '02', title: 'Organize', text: 'BriefReady organizes requirements and highlights confirmed sources, open decisions, and gaps.', icon: ScanSearch, tags: ['Requirements', 'Sources', 'Gaps'], tone: 'violet' },
  { number: '03', title: 'Align', text: 'Resolve open questions and turn the findings into a focused, actionable project brief.', icon: ClipboardCheck, tags: ['Client questions', 'Decisions', 'Final brief'], tone: 'mint' },
];

export function LandingPage() {
  const { isAuthenticated } = useAuth();
  const reduceMotion = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const reveal = reduceMotion ? {} : { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.18 }, transition: { duration: 0.65, ease: 'easeOut' as const } };

  return (
    <main className="br-landing">
      <header className="br-nav-wrap">
        <nav className="br-nav" aria-label="Main navigation">
          <Link to="/" className="br-brand" aria-label="BriefReady home"><span className="br-brand-mark">✳</span><span>Brief<span>Ready</span></span></Link>
          <div className={`br-nav-links ${menuOpen ? 'is-open' : ''}`}>
            <a href="#workflow" onClick={() => setMenuOpen(false)}>How it works</a>
            <a href="#capabilities" onClick={() => setMenuOpen(false)}>Capabilities</a>
            <a href="#teams" onClick={() => setMenuOpen(false)}>For teams</a>
          </div>
          <div className="br-nav-actions">
            {isAuthenticated ? (
              <Link className="br-button br-button-primary br-nav-cta" to="/app">
                Go to Workspace <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <Link className="br-login-link" to="/login">Log in</Link>
                <Link className="br-button br-button-primary br-nav-cta" to="/register">Get started <ArrowRight size={16}/></Link>
              </>
            )}
          </div>
          <button className="br-menu-toggle" onClick={() => setMenuOpen(v => !v)} aria-label={menuOpen ? 'Close menu' : 'Open menu'}>{menuOpen ? <X/> : <Menu/>}</button>
        </nav>
      </header>

      <section className="br-hero">
        <div className="br-hero-orb br-orb-one"/><div className="br-hero-orb br-orb-two"/>
        <div className="br-hero-grid">
          <motion.div className="br-hero-copy" {...(reduceMotion ? {} : { initial: { opacity: 0, x: -24 }, animate: { opacity: 1, x: 0 }, transition: { duration: 0.8 } })}>
            <div className="br-eyebrow"><Sparkles size={14}/> PROJECT CLARITY, BEFORE CODE</div>
            <h1>Turn complex ideas into <em>clear direction.</em></h1>
            <p className="br-hero-description">Transform scattered client requests into structured, evidence-backed project briefs — and uncover scope gaps before they become costly surprises.</p>
            <div className="br-hero-actions">
              <Link to="/register" className="br-button br-button-primary">Build your first brief <ArrowRight size={17}/></Link>
              <a href="#workflow" className="br-button br-button-secondary"><Play size={15}/> Explore the workflow</a>
            </div>
            <div className="br-mini-flow" aria-label="Capture, Analyse, Align">
              <span><Upload size={17}/> Capture</span><ChevronRight size={17}/><span><BarChart3 size={17}/> Analyse</span><ChevronRight size={17}/><span><CheckCircle2 size={17}/> Align</span>
            </div>
          </motion.div>
          <motion.div className="br-hero-art" aria-label="Iridescent glass abstract sculpture" {...(reduceMotion ? {} : { initial: { opacity: 0, scale: 0.88, rotate: -5 }, animate: { opacity: 1, scale: 1, rotate: 0 }, transition: { duration: 1, delay: 0.15 } })}>
            <div className="br-art-glow"/>
            <motion.img src="/briefready-glass-knot.png" alt="Sculptural interwoven glass ribbons in icy blue and lavender" animate={reduceMotion ? undefined : { y: [0, -11, 0], rotate: [0, 1.5, 0] }} transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}/>
            <motion.span className="br-glass-orb orb-a" animate={reduceMotion ? undefined : { y: [0, -12, 0], x: [0, 5, 0] }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}/>
            <motion.span className="br-glass-orb orb-b" animate={reduceMotion ? undefined : { y: [0, 10, 0], x: [0, -4, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}/>
          </motion.div>
        </div>
        <div className="br-value-strip">
          <div className="br-value-intro"><span>WHY BRIEFREADY?</span><strong>From messy requests<br/>to a focused brief.</strong></div>
          {capabilities.map(({ icon: Icon, title, text }) => <div className="br-value-item" key={title}><span className="br-value-icon"><Icon size={20}/></span><div><strong>{title}</strong><small>{text}</small></div></div>)}
        </div>
      </section>

      <section className="br-workflow-section" id="workflow">
        <motion.div className="br-section-heading" {...reveal}>
          <span className="br-eyebrow"><Sparkles size={14}/> HOW IT WORKS</span>
          <h2>From chaos to clarity —<br/><em>in 3 simple steps.</em></h2>
          <p>Capture, analyse and align — all in one intelligent workflow.</p>
        </motion.div>
        <div className="br-workflow">
          {stages.map(({ number, title, text, tags, tone }, index) => (
            <div className="br-stage-wrap" key={number}>
              <motion.article className={`br-stage br-stage-${tone}`} {...reveal} transition={{ duration: 0.6, delay: index * 0.12 }}>
                <div className="br-stage-title"><span>{number}</span><h3>{title}</h3></div>
                <p>{text}</p>
                <div className="br-stage-visual">
                  {index === 0 && <div className="br-input-stack"><div className="br-mini-doc"><MessageCircle/><i/><i/><i/></div><div className="br-mini-mail"><span>✉</span><i/></div><div className="br-mini-voice"><AudioLines/><small>Voice note</small></div></div>}
                  {index === 1 && <div className="br-analysis-visual"><div className="br-analysis-sheet"><b/><i/><i/><i/><div className="br-bars"><span/><span/><span/><span/></div></div><div className="br-search-lens"><ScanSearch/></div><span className="br-analysis-dot dot-one"/><span className="br-analysis-dot dot-two"/></div>}
                  {index === 2 && <div className="br-final-visual"><div className="br-check-sheet"><b>PROJECT BRIEF</b>{[1,2,3,4].map(n=><span key={n}><Check size={13}/><i/></span>)}</div><div className="br-final-check"><Check size={26}/></div></div>}
                </div>
                <div className="br-stage-tags">{tags.map(tag => <span key={tag}>{tag}</span>)}</div>
              </motion.article>
              {index < 2 && <motion.div className="br-flow-arrow" aria-hidden="true" initial={reduceMotion ? false : { opacity: 0, scaleX: 0.4 }} whileInView={{ opacity: 1, scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.7, delay: 0.3 + index * 0.15 }}><svg viewBox="0 0 120 42" fill="none"><path d="M3 29 C35 2 73 2 103 20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="5 7"/><path d="M91 9 L105 21 L88 27" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg></motion.div>}
            </div>
          ))}
        </div>
        <div className="br-workflow-note"><ShieldCheck size={17}/> Decisions stay connected to their evidence, so your team can move forward with confidence.</div>
      </section>

      <section className="br-demo-section" id="demo">
        <motion.div className="br-demo-copy" {...reveal}>
          <span className="br-eyebrow"><Play size={13}/> PRODUCT WALKTHROUGH</span>
          <h2>See the clarity<br/><em>take shape.</em></h2>
          <p>Follow a project from the first client message to a structured brief. Explore the workspace and see how evidence, assumptions and scope decisions stay connected.</p>
          <ul><li><CheckCircle2/> Turn raw requests into organised requirements</li><li><CheckCircle2/> Spot unanswered questions and scope risks</li><li><CheckCircle2/> Share a brief your team can act on</li></ul>
          <Link to="/register" className="br-text-link">Try BriefReady <ArrowUpRight size={16}/></Link>
        </motion.div>
        <motion.div className="br-laptop-wrap" {...reveal}>
          <div className="br-laptop">
            <div className="br-laptop-camera"/><div className="br-laptop-screen">
              <div className="br-demo-appbar"><span className="br-demo-logo">✳ BriefReady</span><span>Project workspace</span><span className="br-demo-avatar">A</span></div>
              <div className="br-demo-layout"><aside><i/><i/><i/><i/><i/></aside><div className="br-demo-main"><small>PROJECT OVERVIEW</small><h4>Website redesign</h4><div className="br-demo-metrics"><span><b>86%</b><small>Clarity score</small></span><span><b>12</b><small>Requirements</small></span><span><b>4</b><small>Open questions</small></span></div><div className="br-demo-panels"><div><b>Requirement evidence</b><i/><i/><i/><i/></div><div><b>Scope signals</b><span className="br-demo-ring">3</span><small>Items to review</small></div></div><div className="br-demo-progress"><span/></div></div></div>
              {demoPlaying && <div className="br-demo-overlay"><div><span className="br-demo-play-pulse"><Play fill="currentColor"/></span><b>Product walkthrough</b><small>Add your recorded product demo video here.</small></div></div>}
            </div>
          </div>
          <div className="br-laptop-base"/>
          <button className="br-demo-play" onClick={() => setDemoPlaying(v => !v)} aria-label={demoPlaying ? 'Close demo placeholder' : 'Play product demo'}>{demoPlaying ? <X size={19}/> : <Play size={19} fill="currentColor"/>}</button>
          <span className="br-demo-caption">A closer look at the BriefReady workspace</span>
        </motion.div>
      </section>

      <section className="br-capabilities-section" id="capabilities">
        <motion.div className="br-section-heading br-cap-heading" {...reveal}><span className="br-eyebrow"><Layers3 size={14}/> BUILT FOR PROJECT CLARITY</span><h2>Everything important,<br/><em>in one clear view.</em></h2><p>Go beyond a project summary. Understand the decisions, evidence and uncertainties shaping the work.</p></motion.div>
        <div className="br-cap-grid">{capabilities.map(({ icon: Icon, title, text }, i) => <motion.article className="br-cap-card" key={title} {...reveal} transition={{ duration: 0.55, delay: i * 0.07 }}><span className="br-cap-icon"><Icon size={21}/></span><h3>{title}</h3><p>{text}</p><ArrowUpRight className="br-cap-arrow" size={17}/></motion.article>)}</div>
      </section>

      <section className="br-teams-section" id="teams">
        <motion.div {...reveal}><span className="br-eyebrow"><Workflow size={14}/> MADE FOR BETTER HANDOFFS</span><h2>Less guesswork.<br/><em>More aligned work.</em></h2><p>Whether you're a freelancer, an agency or a delivery team, BriefReady helps everyone work from the same understanding before execution begins.</p></motion.div>
        <motion.div className="br-team-points" {...reveal}><div><span>01</span><b>Freelancers</b><small>Set expectations clearly before work starts.</small></div><div><span>02</span><b>Agencies</b><small>Keep client decisions and scope visible.</small></div><div><span>03</span><b>Project teams</b><small>Give everyone one shared source of clarity.</small></div></motion.div>
      </section>

      <section className="br-faq-section">
        <motion.div {...reveal}><span className="br-eyebrow"><CircleHelp size={14}/> QUICK ANSWERS</span><h2>Good questions.<br/><em>Clear answers.</em></h2></motion.div>
        <div className="br-faq-list">{[
          ['What can I use as project input?', 'Start with client messages, emails, discovery notes, documents or other project requirements. BriefReady helps bring the information into one structured view.'],
          ['Does BriefReady replace client conversations?', 'No. It helps you identify what is unclear and prepare focused questions, so conversations become more useful and decisions are easier to track.'],
          ['What do I get at the end?', 'A structured project brief with requirements, evidence, assumptions, open questions and scope considerations that your team can use to align before execution.'],
        ].map(([q,a],i)=><div className="br-faq-item" key={q}><button onClick={()=>setFaqOpen(faqOpen===i?null:i)} aria-expanded={faqOpen===i}><span>{q}</span><span>{faqOpen===i?'−':'+'}</span></button>{faqOpen===i&&<p>{a}</p>}</div>)}</div>
      </section>

      <section className="br-final-cta"><div className="br-cta-glow"/><span className="br-eyebrow"><Sparkles size={14}/> START WITH CLARITY</span><h2>Make the next project<br/><em>your clearest one yet.</em></h2><p>Bring the details together. Find the gaps. Move forward with confidence.</p><Link to="/register" className="br-button br-button-primary">Build your first brief <ArrowRight size={17}/></Link></section>

      <footer className="br-footer"><Link to="/" className="br-brand"><span className="br-brand-mark">✳</span><span>Brief<span>Ready</span></span></Link><small>Project clarity, before code.</small><div><a href="#workflow">How it works</a><a href="#capabilities">Capabilities</a><Link to="/login">Log in</Link></div><small>© {new Date().getFullYear()} BriefReady</small></footer>
    </main>
  );
}
