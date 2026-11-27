import type { HelpArea, Objective } from '@/domain/types';
import type { IconName } from '@/ui/Icon';
import { labels, t } from '@/i18n';

export const HELP_LABEL: Record<HelpArea, string> = labels({
  replies: 'help.replies',
  reading: 'help.reading',
  ghosting: 'help.ghosting',
  dates: 'help.dates',
  openers: 'help.openers',
  profile: 'help.profile',
  confidence: 'help.confidence',
});

export const HELP_ICON: Record<HelpArea, IconName> = {
  replies: 'message-circle',
  reading: 'eye',
  ghosting: 'moon',
  dates: 'calendar',
  openers: 'send',
  profile: 'user-check',
  confidence: 'trending-up',
};

export const OBJECTIVE_OPTIONS: Record<Objective, { label: string; body: string }> = {
  relationship: {
    get label() {
      return t('objective.relationship');
    },
    get body() {
      return t('objective.relationshipBody');
    },
  },
  open: {
    get label() {
      return t('objective.open');
    },
    get body() {
      return t('objective.openBody');
    },
  },
  casual: {
    get label() {
      return t('objective.casual');
    },
    get body() {
      return t('objective.casualBody');
    },
  },
  confidence: {
    get label() {
      return t('objective.confidence');
    },
    get body() {
      return t('objective.confidenceBody');
    },
  },
};
