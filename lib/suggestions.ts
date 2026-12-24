/** Requests the app offers. Each one has to work without a language model too. */
export const prompts = {
  triage: "What needs my attention?",
  prepare: "Prepare me for my next meeting",
  clashes: "Do I have any conflicts tomorrow?",
  followUps: "Show my open follow-ups",
};

export const suggestions = [
  { label: "Triage my inbox", prompt: prompts.triage },
  { label: "Prepare my next meeting", prompt: prompts.prepare },
  { label: "Check for clashes", prompt: prompts.clashes },
  { label: "List my follow-ups", prompt: prompts.followUps },
];
