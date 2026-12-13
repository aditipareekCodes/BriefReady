import { defineMessages } from '../core';

/** Shared UI primitives: brand tagline, help tips, toasts and status badges. */
export default defineMessages(
  {
    tagline: 'Clarity Before Code.',
    helpFor: 'Help: {term}',
    dismissNotification: 'Dismiss notification',

    // Brief status badges
    briefStatusReady: 'Ready to Build',
    briefStatusInReview: 'In Review',
    briefStatusNeedsClarification: 'Needs Discussion',

    // Impact badges
    impactHigh: 'High Impact',

    // Verification badges
    verificationConfirmed: 'Verified Quote',
    verificationUnverified: 'Unverified',
    verificationNeedsReview: 'Needs Review',
  },
  {
    hi: {
      tagline: 'कोड से पहले स्पष्टता।',
      helpFor: 'सहायता: {term}',
      dismissNotification: 'सूचना हटाएँ',

      briefStatusReady: 'काम शुरू करने को तैयार',
      briefStatusInReview: 'समीक्षा में',
      briefStatusNeedsClarification: 'चर्चा ज़रूरी',

      impactHigh: 'उच्च प्रभाव',

      verificationConfirmed: 'पुष्ट उद्धरण',
      verificationUnverified: 'असत्यापित',
      verificationNeedsReview: 'समीक्षा ज़रूरी',
    },
    mr: {
      tagline: 'कोडपूर्वी स्पष्टता.',
      helpFor: 'मदत: {term}',
      dismissNotification: 'सूचना काढा',

      briefStatusReady: 'काम सुरू करण्यास तयार',
      briefStatusInReview: 'पुनरावलोकनात',
      briefStatusNeedsClarification: 'चर्चा आवश्यक',

      impactHigh: 'उच्च प्रभाव',

      verificationConfirmed: 'पडताळलेले अवतरण',
      verificationUnverified: 'न पडताळलेले',
      verificationNeedsReview: 'पुनरावलोकन आवश्यक',
    },
  }
);
