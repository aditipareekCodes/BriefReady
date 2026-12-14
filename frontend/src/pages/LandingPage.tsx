
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, AudioLines, BarChart3, Check, CheckCircle2, ChevronRight, CircleHelp, ClipboardCheck, FileText, Fingerprint, Layers3, Menu, MessageCircle, Play, ScanSearch, ShieldCheck, Sparkles, Upload, Workflow, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { useAuth } from '../hooks/authContext';
import { useI18n, type TranslationKey } from '../i18n';

const capabilities: { icon: typeof FileText; titleKey: TranslationKey; textKey: TranslationKey }[] = [
  { icon: FileText, titleKey: 'landing.capSourcesTitle', textKey: 'landing.capSourcesText' },
  { icon: Fingerprint, titleKey: 'landing.capDecisionsTitle', textKey: 'landing.capDecisionsText' },
  { icon: Layers3, titleKey: 'landing.capChangesTitle', textKey: 'landing.capChangesText' },
  { icon: MessageCircle, titleKey: 'landing.capQuestionsTitle', textKey: 'landing.capQuestionsText' },
];

const stages: { number: string; titleKey: TranslationKey; textKey: TranslationKey; icon: typeof Upload; tagKeys: TranslationKey[]; tone: string }[] = [
  { number: '01', titleKey: 'landing.stageCaptureTitle', textKey: 'landing.stageCaptureText', icon: Upload, tagKeys: ['landing.stageCaptureTagMessages', 'landing.stageCaptureTagDocuments', 'landing.stageCaptureTagVoice'], tone: 'blue' },
  { number: '02', titleKey: 'landing.stageOrganizeTitle', textKey: 'landing.stageOrganizeText', icon: ScanSearch, tagKeys: ['landing.stageOrganizeTagRequirements', 'landing.stageOrganizeTagSources', 'landing.stageOrganizeTagGaps'], tone: 'violet' },
  { number: '03', titleKey: 'landing.stageAlignTitle', textKey: 'landing.stageAlignText', icon: ClipboardCheck, tagKeys: ['landing.stageAlignTagQuestions', 'landing.stageAlignTagDecisions', 'landing.stageAlignTagBrief'], tone: 'mint' },
];

const faqs: [TranslationKey, TranslationKey][] = [
  ['landing.faq1Question', 'landing.faq1Answer'],
  ['landing.faq2Question', 'landing.faq2Answer'],
  ['landing.faq3Question', 'landing.faq3Answer'],
];

export function LandingPage() {
  const { isAuthenticated } = useAuth();
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const reveal = reduceMotion ? {} : { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.18 }, transition: { duration: 0.65, ease: 'easeOut' as const } };

  return (
    <main className="br-landing">
      <header className="br-nav-wrap">
        <nav className="br-nav" aria-label={t('landing.mainNavigation')}>
          <Link to="/" className="br-brand" aria-label={t('landing.brandHome')}><span className="br-brand-mark">✳</span><span>Brief<span>Ready</span></span></Link>
          <div className={`br-nav-links ${menuOpen ? 'is-open' : ''}`}>
            <a href="#workflow" onClick={() => setMenuOpen(false)}>{t('landing.navHowItWorks')}</a>
            <a href="#capabilities" onClick={() => setMenuOpen(false)}>{t('landing.navCapabilities')}</a>
            <a href="#teams" onClick={() => setMenuOpen(false)}>{t('landing.navTeams')}</a>
          </div>
          <div className="br-nav-actions">
            <LanguageSwitcher />
            {isAuthenticated ? (
              <Link className="br-button br-button-primary br-nav-cta" to="/app">
                {t('landing.goToWorkspace')} <ArrowRight size={16} />
              </Link>
            ) : (
              <>
                <Link className="br-login-link" to="/login">{t('landing.logIn')}</Link>
                <Link className="br-button br-button-primary br-nav-cta" to="/register">{t('landing.getStarted')} <ArrowRight size={16}/></Link>
              </>
            )}
          </div>
          <button className="br-menu-toggle" onClick={() => setMenuOpen(v => !v)} aria-label={menuOpen ? t('common.closeMenu') : t('common.openMenu')}>{menuOpen ? <X/> : <Menu/>}</button>
        </nav>
      </header>

      <section className="br-hero">
        <div className="br-hero-orb br-orb-one"/><div className="br-hero-orb br-orb-two"/>
        <div className="br-hero-grid">
          <motion.div className="br-hero-copy" {...(reduceMotion ? {} : { initial: { opacity: 0, x: -24 }, animate: { opacity: 1, x: 0 }, transition: { duration: 0.8 } })}>
            <div className="br-eyebrow"><Sparkles size={14}/> {t('landing.heroEyebrow')}</div>
            <h1>{t('landing.heroTitleLead')} <em>{t('landing.heroTitleEm')}</em></h1>
            <p className="br-hero-description">{t('landing.heroDescription')}</p>
            <div className="br-hero-actions">
              <Link to="/register" className="br-button br-button-primary">{t('landing.buildFirstBrief')} <ArrowRight size={17}/></Link>
              <a href="#workflow" className="br-button br-button-secondary"><Play size={15}/> {t('landing.exploreWorkflow')}</a>
            </div>
            <div className="br-mini-flow" aria-label={t('landing.miniFlowLabel')}>
              <span><Upload size={17}/> {t('landing.flowCapture')}</span><ChevronRight size={17}/><span><BarChart3 size={17}/> {t('landing.flowAnalyse')}</span><ChevronRight size={17}/><span><CheckCircle2 size={17}/> {t('landing.flowAlign')}</span>
            </div>
          </motion.div>
          <motion.div className="br-hero-art" aria-label={t('landing.heroArtLabel')} {...(reduceMotion ? {} : { initial: { opacity: 0, scale: 0.88, rotate: -5 }, animate: { opacity: 1, scale: 1, rotate: 0 }, transition: { duration: 1, delay: 0.15 } })}>
            <div className="br-art-glow"/>
            <motion.img src="/briefready-glass-knot.png" alt={t('landing.heroImageAlt')} animate={reduceMotion ? undefined : { y: [0, -11, 0], rotate: [0, 1.5, 0] }} transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}/>
            <motion.span className="br-glass-orb orb-a" animate={reduceMotion ? undefined : { y: [0, -12, 0], x: [0, 5, 0] }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}/>
            <motion.span className="br-glass-orb orb-b" animate={reduceMotion ? undefined : { y: [0, 10, 0], x: [0, -4, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}/>
          </motion.div>
        </div>
        <div className="br-value-strip">
          <div className="br-value-intro"><span>{t('landing.whyEyebrow')}</span><strong>{t('landing.whyTitleLine1')}<br/>{t('landing.whyTitleLine2')}</strong></div>
          {capabilities.map(({ icon: Icon, titleKey, textKey }) => <div className="br-value-item" key={titleKey}><span className="br-value-icon"><Icon size={20}/></span><div><strong>{t(titleKey)}</strong><small>{t(textKey)}</small></div></div>)}
        </div>
      </section>

      <section className="br-workflow-section" id="workflow">
        <motion.div className="br-section-heading" {...reveal}>
          <span className="br-eyebrow"><Sparkles size={14}/> {t('landing.howEyebrow')}</span>
          <h2>{t('landing.howTitleLine1')}<br/><em>{t('landing.howTitleEm')}</em></h2>
          <p>{t('landing.howDescription')}</p>
        </motion.div>
        <div className="br-workflow">
          {stages.map(({ number, titleKey, textKey, tagKeys, tone }, index) => (
            <div className="br-stage-wrap" key={number}>
              <motion.article className={`br-stage br-stage-${tone}`} {...reveal} transition={{ duration: 0.6, delay: index * 0.12 }}>
                <div className="br-stage-title"><span>{number}</span><h3>{t(titleKey)}</h3></div>
                <p>{t(textKey)}</p>
                <div className="br-stage-visual">
                  {index === 0 && <div className="br-input-stack"><div className="br-mini-doc"><MessageCircle/><i/><i/><i/></div><div className="br-mini-mail"><span>✉</span><i/></div><div className="br-mini-voice"><AudioLines/><small>{t('landing.voiceNote')}</small></div></div>}
                  {index === 1 && <div className="br-analysis-visual"><div className="br-analysis-sheet"><b/><i/><i/><i/><div className="br-bars"><span/><span/><span/><span/></div></div><div className="br-search-lens"><ScanSearch/></div><span className="br-analysis-dot dot-one"/><span className="br-analysis-dot dot-two"/></div>}
                  {index === 2 && <div className="br-final-visual"><div className="br-check-sheet"><b>{t('landing.projectBriefLabel')}</b>{[1,2,3,4].map(n=><span key={n}><Check size={13}/><i/></span>)}</div><div className="br-final-check"><Check size={26}/></div></div>}
                </div>
                <div className="br-stage-tags">{tagKeys.map(tagKey => <span key={tagKey}>{t(tagKey)}</span>)}</div>
              </motion.article>
              {index < 2 && <motion.div className="br-flow-arrow" aria-hidden="true" initial={reduceMotion ? false : { opacity: 0, scaleX: 0.4 }} whileInView={{ opacity: 1, scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.7, delay: 0.3 + index * 0.15 }}><svg viewBox="0 0 120 42" fill="none"><path d="M3 29 C35 2 73 2 103 20" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="5 7"/><path d="M91 9 L105 21 L88 27" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg></motion.div>}
            </div>
          ))}
        </div>
        <div className="br-workflow-note"><ShieldCheck size={17}/> {t('landing.workflowNote')}</div>
      </section>

      <section className="br-demo-section" id="demo">
        <motion.div className="br-demo-copy" {...reveal}>
          <span className="br-eyebrow"><Play size={13}/> {t('landing.demoEyebrow')}</span>
          <h2>{t('landing.demoTitleLine1')}<br/><em>{t('landing.demoTitleEm')}</em></h2>
          <p>{t('landing.demoDescription')}</p>
          <ul><li><CheckCircle2/> {t('landing.demoBullet1')}</li><li><CheckCircle2/> {t('landing.demoBullet2')}</li><li><CheckCircle2/> {t('landing.demoBullet3')}</li></ul>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/register" className="br-text-link">{t('landing.tryBriefReady')} <ArrowUpRight size={16}/></Link>
            <a
              href="https://youtu.be/pmLdO1dK_KI?si=WklC7yKKyCswGRq6"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-[#ff0033]/10 border border-[#ff0033]/25 px-4 py-2 text-[13.5px] font-semibold text-[#c40027] hover:bg-[#ff0033]/15 transition-colors"
            >
              <Play size={14} fill="currentColor" /> Watch Tutorial on YouTube <ArrowUpRight size={15} />
            </a>
          </div>
        </motion.div>
        <motion.div className="br-laptop-wrap" {...reveal}>
          <div className="br-laptop">
            <div className="br-laptop-camera"/><div className="br-laptop-screen">
              <div className="br-demo-appbar"><span className="br-demo-logo">✳ BriefReady</span><span>{t('landing.demoWorkspace')}</span><span className="br-demo-avatar">A</span></div>
              <div className="br-demo-layout"><aside><i/><i/><i/><i/><i/></aside><div className="br-demo-main"><small>{t('landing.demoOverview')}</small><h4>{t('landing.demoProjectName')}</h4><div className="br-demo-metrics"><span><b>86%</b><small>{t('landing.demoClarityScore')}</small></span><span><b>12</b><small>{t('landing.demoRequirements')}</small></span><span><b>4</b><small>{t('landing.demoOpenQuestions')}</small></span></div><div className="br-demo-panels"><div><b>{t('landing.demoRequirementEvidence')}</b><i/><i/><i/><i/></div><div><b>{t('landing.demoScopeSignals')}</b><span className="br-demo-ring">3</span><small>{t('landing.demoItemsToReview')}</small></div></div><div className="br-demo-progress"><span/></div></div></div>
              {demoPlaying && (
                <div className="br-demo-overlay" style={{ padding: 0, background: '#000' }}>
                  <iframe
                    src="https://www.youtube.com/embed/pmLdO1dK_KI?autoplay=1"
                    title="BriefReady YouTube Tutorial"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    style={{ width: '100%', height: '100%', border: 0 }}
                  />
                </div>
              )}
            </div>
          </div>
          <div className="br-laptop-base"/>
          <button className="br-demo-play" onClick={() => setDemoPlaying(v => !v)} aria-label={demoPlaying ? t('landing.closeDemo') : t('landing.playDemo')}>{demoPlaying ? <X size={19}/> : <Play size={19} fill="currentColor"/>}</button>
          <span className="br-demo-caption">{t('landing.demoCaption')}</span>
        </motion.div>
      </section>

      <section className="br-capabilities-section" id="capabilities">
        <motion.div className="br-section-heading br-cap-heading" {...reveal}><span className="br-eyebrow"><Layers3 size={14}/> {t('landing.capEyebrow')}</span><h2>{t('landing.capTitleLine1')}<br/><em>{t('landing.capTitleEm')}</em></h2><p>{t('landing.capDescription')}</p></motion.div>
        <div className="br-cap-grid">{capabilities.map(({ icon: Icon, titleKey, textKey }, i) => <motion.article className="br-cap-card" key={titleKey} {...reveal} transition={{ duration: 0.55, delay: i * 0.07 }}><span className="br-cap-icon"><Icon size={21}/></span><h3>{t(titleKey)}</h3><p>{t(textKey)}</p><ArrowUpRight className="br-cap-arrow" size={17}/></motion.article>)}</div>
      </section>

      <section className="br-teams-section" id="teams">
        <motion.div {...reveal}><span className="br-eyebrow"><Workflow size={14}/> {t('landing.teamsEyebrow')}</span><h2>{t('landing.teamsTitleLine1')}<br/><em>{t('landing.teamsTitleEm')}</em></h2><p>{t('landing.teamsDescription')}</p></motion.div>
        <motion.div className="br-team-points" {...reveal}><div><span>01</span><b>{t('landing.teamFreelancers')}</b><small>{t('landing.teamFreelancersText')}</small></div><div><span>02</span><b>{t('landing.teamAgencies')}</b><small>{t('landing.teamAgenciesText')}</small></div><div><span>03</span><b>{t('landing.teamProjectTeams')}</b><small>{t('landing.teamProjectTeamsText')}</small></div></motion.div>
      </section>

      <section className="br-faq-section">
        <motion.div {...reveal}><span className="br-eyebrow"><CircleHelp size={14}/> {t('landing.faqEyebrow')}</span><h2>{t('landing.faqTitleLine1')}<br/><em>{t('landing.faqTitleEm')}</em></h2></motion.div>
        <div className="br-faq-list">{faqs.map(([q,a],i)=><div className="br-faq-item" key={q}><button onClick={()=>setFaqOpen(faqOpen===i?null:i)} aria-expanded={faqOpen===i}><span>{t(q)}</span><span>{faqOpen===i?'−':'+'}</span></button>{faqOpen===i&&<p>{t(a)}</p>}</div>)}</div>
      </section>

      <section className="br-final-cta"><div className="br-cta-glow"/><span className="br-eyebrow"><Sparkles size={14}/> {t('landing.ctaEyebrow')}</span><h2>{t('landing.ctaTitleLine1')}<br/><em>{t('landing.ctaTitleEm')}</em></h2><p>{t('landing.ctaDescription')}</p><Link to="/register" className="br-button br-button-primary">{t('landing.buildFirstBrief')} <ArrowRight size={17}/></Link></section>

      <footer className="br-footer"><Link to="/" className="br-brand"><span className="br-brand-mark">✳</span><span>Brief<span>Ready</span></span></Link><small>{t('landing.footerTagline')}</small><div><a href="#workflow">{t('landing.navHowItWorks')}</a><a href="#capabilities">{t('landing.navCapabilities')}</a><Link to="/login">{t('landing.logIn')}</Link></div><small>{t('landing.copyright', { year: new Date().getFullYear() })}</small></footer>
    </main>
  );
}
