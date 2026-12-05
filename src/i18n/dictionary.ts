/** Merges every section. Add a section here when creating one. */
import * as settings from './sections/settings';
import * as importing from './sections/importing';
import * as tools from './sections/tools';
import * as dates from './sections/dates';
import * as person from './sections/person';
import * as people from './sections/people';
import * as home from './sections/home';
import * as domain from './sections/domain';
import * as time from './sections/time';
import * as ui from './sections/ui';
import * as account from './sections/account';
import * as growth from './sections/growth';
import * as admin from './sections/admin';
import * as radar from './sections/radar';
import * as extras from './sections/extras';

export const en = {
  ...settings.en,
  ...importing.en,
  ...tools.en,
  ...dates.en,
  ...person.en,
  ...people.en,
  ...home.en,
  ...time.en,
  ...domain.en,
  ...ui.en,
  ...account.en,
  ...growth.en,
  ...admin.en,
  ...radar.en,
  ...extras.en,
};

export type Key = keyof typeof en;

export const fr: Record<Key, string> = {
  ...settings.fr,
  ...importing.fr,
  ...tools.fr,
  ...dates.fr,
  ...person.fr,
  ...people.fr,
  ...home.fr,
  ...time.fr,
  ...domain.fr,
  ...ui.fr,
  ...account.fr,
  ...growth.fr,
  ...admin.fr,
  ...radar.fr,
  ...extras.fr,
};
