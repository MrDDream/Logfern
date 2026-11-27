// Texte affiché pour une entrée, dans la langue de l'interface.

import type { Lang } from './format';
import type { LogEntry } from './types';
import { winMessage } from './winEvents';

/** Message lisible : gabarit traduit pour les événements Windows sans message rendu, sinon le message tel quel. */
export function displayMsg(e: LogEntry, lang: Lang): string {
  if (e.win && !e.full) return winMessage(e.win, lang);
  return e.msg;
}
