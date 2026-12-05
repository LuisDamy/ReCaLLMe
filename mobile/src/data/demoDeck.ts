import { StudySession } from '../types';

export const DEMO_STUDY_SESSION: StudySession = {
  id: 'demo-photosynthesis-session',
  title: 'Photosynthesis & Cellular Energy (Demo)',
  createdAt: '2026-12-05T12:00:00.000Z',
  rawText: `# Photosynthesis Overview

Photosynthesis converts solar energy into chemical energy stored in glucose inside plant chloroplasts.

## 1. Light-Dependent Reactions (Thylakoid Membranes)
- Chlorophyll absorbs red and blue wavelengths of light while reflecting green light.
- Water molecules undergo photolysis (splitting of H2O), releasing O2 gas as a byproduct and providing electrons.
- Electron transport generates ATP and NADPH, which act as chemical energy carriers for the next stage.

## 2. Calvin Cycle / Light-Independent Reactions (Stroma)
- Takes place in the fluid-filled stroma surrounding thylakoids.
- The enzyme RuBisCO catalyzes carbon fixation by attaching atmospheric CO2 to RuBP.
- Consumes ATP and NADPH produced by the light reactions to synthesize G3P, which forms glucose.

## 3. Limiting Factors
- Light intensity, CO2 concentration, and temperature govern the rate of photosynthesis; extreme heat denatures RuBisCO and triggers photorespiration.`,
  mindMap: {
    topic: 'Photosynthesis',
    nodes: [
      {
        id: 'root',
        title: 'Photosynthesis',
        summary: 'Biological process in chloroplasts converting light energy, water, and CO2 into glucose and oxygen.',
        parent: null,
        level: 0,
      },
      {
        id: 'b1',
        title: 'Light Reactions',
        summary: 'Occur in thylakoid membranes where chlorophyll captures light to split water and produce ATP and NADPH.',
        parent: 'root',
        level: 1,
      },
      {
        id: 'b1_s1',
        title: 'Chlorophyll & Photolysis',
        summary: 'Chlorophyll absorbs red/blue light; H2O splits into electrons, protons, and O2 gas.',
        parent: 'b1',
        level: 2,
      },
      {
        id: 'b1_s2',
        title: 'ATP & NADPH Carriers',
        summary: 'Short-term energy and electron carriers shuttled from thylakoids into the stroma.',
        parent: 'b1',
        level: 2,
      },
      {
        id: 'b2',
        title: 'Calvin Cycle',
        summary: 'Light-independent pathway in the stroma using ATP, NADPH, and CO2 to build G3P and glucose.',
        parent: 'root',
        level: 1,
      },
      {
        id: 'b2_s1',
        title: 'RuBisCO Carbon Fixation',
        summary: 'Enzyme RuBisCO attaches inorganic CO2 onto RuBP to start sugar synthesis.',
        parent: 'b2',
        level: 2,
      },
      {
        id: 'b3',
        title: 'Limiting Factors',
        summary: 'Light intensity, CO2 availability, and temperature control photosynthetic speed; excess heat causes photorespiration.',
        parent: 'root',
        level: 1,
      },
    ],
    edges: [
      { id: 'e_root_b1', source: 'root', target: 'b1', relation: 'stage 1 in thylakoids' },
      { id: 'e_b1_s1', source: 'b1', target: 'b1_s1', relation: 'splits H2O via' },
      { id: 'e_b1_s2', source: 'b1', target: 'b1_s2', relation: 'generates carriers' },
      { id: 'e_root_b2', source: 'root', target: 'b2', relation: 'stage 2 in stroma' },
      { id: 'e_b2_s1', source: 'b2', target: 'b2_s1', relation: 'fixes CO2 with' },
      { id: 'e_root_b3', source: 'root', target: 'b3', relation: 'constrained by' },
    ],
  },
  cards: [
    {
      type: 'flashcard',
      question: 'Where do the light-dependent reactions take place, and what energy carriers do they produce?',
      answer: 'In the thylakoid membranes; they produce ATP and NADPH (plus O2 from splitting water).',
      options: [],
      explanation: 'ATP and NADPH carry energy and electrons from the thylakoids to the Calvin cycle.',
    },
    {
      type: 'mcq',
      question: 'Which enzyme catalyzes carbon fixation in the Calvin cycle?',
      answer: 'RuBisCO',
      options: ['RuBisCO', 'ATP synthase', 'Amylase', 'DNA polymerase'],
      explanation: 'RuBisCO attaches atmospheric CO2 to RuBP in the chloroplast stroma.',
    },
    {
      type: 'flashcard',
      question: 'Why do plant leaves appear green?',
      answer: 'Chlorophyll absorbs red and blue light wavelengths strongly while reflecting green light.',
      options: [],
      explanation: 'Reflected wavelengths are what reach our eyes.',
    },
    {
      type: 'mcq',
      question: 'Where does the oxygen gas (O2) released during photosynthesis come from?',
      answer: 'Photolysis (splitting) of water molecules (H2O)',
      options: [
        'Photolysis (splitting) of water molecules (H2O)',
        'Breakdown of carbon dioxide (CO2) by RuBisCO',
        'Fermentation of glucose in the stroma',
        'Oxidation of NADPH',
      ],
      explanation: 'Water is split in the thylakoid space during the light-dependent reactions.',
    },
  ],
  nodeProgress: {
    root: { mastery: 'unlocked' },
    b1: { mastery: 'locked' },
    b1_s1: { mastery: 'locked' },
    b1_s2: { mastery: 'locked' },
    b2: { mastery: 'locked' },
    b2_s1: { mastery: 'locked' },
    b3: { mastery: 'locked' },
  },
  cardRatings: {},
};
