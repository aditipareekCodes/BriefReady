// Central registry of every translation namespace. Each namespace lives in its own file.
// Add new namespaces here; keys inside a namespace are referenced as '<namespace>.<key>'.
import agreements from './agreements';
import ambiguity from './ambiguity';
import analysis from './analysis';
import app from './app';
import assumptionDebt from './assumptionDebt';
import auth from './auth';
import blueprint from './blueprint';
import briefs from './briefs';
import clarity from './clarity';
import common from './common';
import dashboard from './dashboard';
import errors from './errors';
import evidence from './evidence';
import expectation from './expectation';
import feasibility from './feasibility';
import finalBrief from './finalBrief';
import github from './github';
import googleMeet from './googleMeet';
import health from './health';
import jira from './jira';
import landing from './landing';
import meetings from './meetings';
import memory from './memory';
import nav from './nav';
import negotiator from './negotiator';
import onboarding from './onboarding';
import passwordReset from './passwordReset';
import portal from './portal';
import portalAdmin from './portalAdmin';
import profile from './profile';
import questionnaireModal from './questionnaireModal';
import questions from './questions';
import responses from './responses';
import scopeCreep from './scopeCreep';
import settings from './settings';
import store from './store';
import timeMachine from './timeMachine';
import ui from './ui';
import vague from './vague';
import voice from './voice';

export const messages = {
  agreements,
  ambiguity,
  analysis,
  app,
  assumptionDebt,
  auth,
  blueprint,
  briefs,
  clarity,
  common,
  dashboard,
  errors,
  evidence,
  expectation,
  feasibility,
  finalBrief,
  github,
  googleMeet,
  health,
  jira,
  landing,
  meetings,
  memory,
  nav,
  negotiator,
  onboarding,
  passwordReset,
  portal,
  portalAdmin,
  profile,
  questionnaireModal,
  questions,
  responses,
  scopeCreep,
  settings,
  store,
  timeMachine,
  ui,
  vague,
  voice,
} as const;

export type Messages = typeof messages;
export type Namespace = keyof Messages;
export type TranslationKey = {
  [N in Namespace]: `${N}.${Extract<keyof Messages[N]['en'], string>}`;
}[Namespace];
