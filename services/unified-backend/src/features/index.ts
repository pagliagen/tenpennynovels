/**
 * Registro di tutte le feature: un array di import statici, niente
 * caricamento dinamico né scanning del filesystem (§3.4/§7 invariante 6
 * di docs/refactor/FEATURE-MODULES-PLAN.md).
 */
import type { FeatureManifest } from '@core/features/types';
import { bibliotecario } from './bibliotecario/manifest';
import { corporazioni } from './corporazioni/manifest';
import { tickets } from './tickets/manifest';
import { occupazioni } from './occupazioni/manifest';
import { economia } from './economia/manifest';
import { oggetti } from './oggetti/manifest';
import { documenti } from './documenti/manifest';
import { forum } from './forum/manifest';
import { fineSessione } from './fineSessione/manifest';
import { offGameMessages } from './offGameMessages/manifest';
import { skillCheck } from './skillCheck/manifest';
import { statCheck } from './statCheck/manifest';
import { itemUse } from './itemUse/manifest';
import { confronti } from './confronti/manifest';
import { botChat } from './botChat/manifest';
import { editorial, editorialAi } from './editorial/manifest';
import { botAdmin } from './botAdmin/manifest';
import { giornale } from './giornale/manifest';

export const FEATURES: readonly FeatureManifest[] = [bibliotecario, corporazioni, tickets, occupazioni, economia, oggetti, documenti, forum, fineSessione, offGameMessages, skillCheck, statCheck, itemUse, confronti, botChat, editorial, editorialAi, botAdmin, giornale];
