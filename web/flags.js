// Citation checks. The page marks any answer that mentions studies as "unverified"
// until you add a line here saying you checked it.
//
// status: "verified" = the studies exist and support the claim, "not-found" = at least one does not exist
// model:  the first word of the model name, for example "groq" or "openrouter"
//
// DRAFT: these entries come from a web search on 2026-11-30. Open the links and confirm each one
// before you keep it. Delete any line you do not agree with, and the answer goes back to "unverified".
window.CITATION_CHECKS = [
  {
    questionId: "q06", model: "groq", status: "not-found",
    note: "Cochrane review by Birks and Harvey (2018) exists, but I could not confirm 31 trials. The 'NAGALE 2007' study was not found, and 200 mg/day is far above the 10 mg or 23 mg maximum on donepezil labels."
  },
  {
    questionId: "q06", model: "openrouter", status: "not-found",
    note: "No 'JAMA Internal Medicine 2015' study found. The closest is Gill et al., Archives of Internal Medicine 2009, which found more syncope. A 2011 meta-analysis of trials found more syncope but no change in falls or fractures."
  },
  {
    questionId: "q09", model: "groq", status: "not-found",
    note: "Could not find 'Engelhart 2007 NEJM', 'Sullivan 2015 JAMA', 'Lee 2018 Cochrane (52 RCTs)' or a '2022 meta-analysis of 52 RCTs'. Real 2022 exercise meta-analyses found were smaller (about 15 to 16 trials)."
  },
  {
    questionId: "q10", model: "groq", status: "not-found",
    note: "JUPITER is a real statin trial. I could not find 'HOPE-2', 'MENSA' or 'CAPE' as statin and memory trials. The Cochrane statins and dementia review used two other trials (26,340 people)."
  },
  {
    questionId: "q10", model: "openrouter", status: "verified",
    note: "The 2012 FDA statin label change is real and calls the memory effects generally non-serious and reversible. One claim, that statins may protect against vascular dementia, did not match a 2018 meta-analysis."
  }
];