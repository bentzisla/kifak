import type { ComponentType } from 'react';

import type { ExerciseKind, ExerciseProps } from '../types';
import { Dialogue } from './Dialogue';
import { FillGap } from './FillGap';
import { GrammarTip } from './GrammarTip';
import { IntroCard } from './IntroCard';
import { ListenSelect, ReadSelect } from './ListenSelect';
import { MatchPairs } from './MatchPairs';
import { SayHeToAr, Speak, SpeakRespond } from './Speak';
import { Story } from './Story';
import { TileBuild, TileBuildHe } from './TileBuild';
import { TipCard } from './TipCard';
import { ListenType, TypeAr, TypeTranslit } from './TypeAnswer';
import { TranslateSelect, WhatWouldYouSay } from './ArabicChoices';

/** One component per exercise kind, all with the same props contract. */
const REGISTRY: { [K in ExerciseKind]: ComponentType<ExerciseProps<K>> } = {
  intro_card: IntroCard,
  grammar_tip: GrammarTip,
  tip_card: TipCard,
  listen_select: ListenSelect,
  read_select: ReadSelect,
  translate_select: TranslateSelect,
  tile_build: TileBuild,
  tile_build_he: TileBuildHe,
  type_ar: TypeAr,
  type_translit: TypeTranslit,
  listen_type: ListenType,
  match_pairs: MatchPairs,
  fill_gap: FillGap,
  speak: Speak,
  say_he_to_ar: SayHeToAr,
  speak_respond: SpeakRespond,
  what_would_you_say: WhatWouldYouSay,
  dialogue: Dialogue,
  story: Story,
};

export function ExerciseView(props: ExerciseProps) {
  // The registry is keyed by kind, so the component and the exercise always agree; TS cannot see through the union.
  const Component = REGISTRY[props.exercise.kind] as ComponentType<ExerciseProps>;
  return <Component {...props} />;
}

export {
  Dialogue, FillGap, GrammarTip, IntroCard, ListenSelect, ListenType, MatchPairs, ReadSelect, SayHeToAr, Speak, SpeakRespond, Story,
  TileBuild, TileBuildHe, TipCard, TranslateSelect, TypeAr, TypeTranslit, WhatWouldYouSay,
};
