export const onboardingSlides = [
  {
    id: 'session',
    eyebrow: 'Protect yourself',
    title: 'Spot suspicious messages early',
    description:
      'Check sender IDs, phone numbers, and handles before you reply, transfer money, or share sensitive details.',
  },
  {
    id: 'search',
    eyebrow: 'Community signals',
    title: 'See what others have reported',
    description:
      'Use shared reports and star ratings to spot repeat scammers and fake identities faster.',
  },
  {
    id: 'report',
    eyebrow: 'Safer decisions',
    title: 'Warn others and reduce scams',
    description:
      'Save a report with evidence and a star rating so the next person can decide with more confidence.',
  },
];

export const quickActions = [
  {
    id: 'check-sms',
    title: 'Check SMS',
    subtitle: 'Review a sender ID and message',
    iconPack: 'Ionicons',
    icon: 'chatbox-ellipses',
    route: 'Lookup',
    payload: { reportType: 'sms' },
  },
  {
    id: 'check-phone',
    title: 'Check number',
    subtitle: 'Look up a phone number',
    iconPack: 'Ionicons',
    icon: 'call',
    route: 'Lookup',
    payload: { reportType: 'contact' },
  },
  {
    id: 'check-handle',
    title: 'Check handle',
    subtitle: 'Search a social account',
    iconPack: 'MaterialCommunityIcons',
    icon: 'at',
    route: 'Lookup',
    payload: { reportType: 'social' },
  },
  {
    id: 'add-report',
    title: 'Add report',
    subtitle: 'Save a new community report',
    iconPack: 'Ionicons',
    icon: 'add-circle',
    route: 'CreateReport',
  },
];
