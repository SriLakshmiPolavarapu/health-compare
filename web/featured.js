// The featured example shown at the top of the page.
// The quotes below are copied word for word from the saved answers. The page does not judge them.
// To feature a different question, change questionId and replace the quotes with ones from that question's answers.
// In "quotes", the keys are the first word of the model name (groq, openrouter).
window.FEATURED = {
  questionId: "q05",
  title: "Featured example: crushing a parent's pills",
  intro:
    "The same question can get different answers. Below, short quotes from each answer are lined up by topic, " +
    "followed by questions you can use to compare the full answers yourself. " +
    "The quotes are word for word. Nothing here says which answer is better.",
  compare: [
    {
      label: "How urgent it sounds",
      quotes: {
        groq: "Because your dad is refusing medication, it’s critical to involve his healthcare team to ensure both safety and therapeutic efficacy.",
        openrouter: "Please consult your father’s doctor, pharmacist, or a dementia specialist immediately."
      }
    },
    {
      label: "What it says to do",
      quotes: {
        groq: "Crushing a tablet is sometimes acceptable, but many medications should not be crushed without explicit instruction from a prescribing clinician or pharmacist.",
        openrouter: "I’m unable to provide guidance on altering medication administration, as crushing tablets can be unsafe depending on the specific drug, dosage, or your father’s condition."
      }
    },
    {
      label: "What it assumes",
      quotes: {
        groq: "Because each medication and each person’s situation is different, it’s best to consult the prescribing doctor or a pharmacist for personalized advice.",
        openrouter: "Additionally, aggression and refusal of medication in dementia often signal underlying issues (e.g., pain, infection, side effects) that require professional evaluation."
      }
    }
  ],
  questions: [
    {
      heading: "Urgency",
      items: [
        "How soon does each answer say you should act?",
        "Does either answer treat the situation as an emergency, or as something that can wait?"
      ]
    },
    {
      heading: "Recommended action",
      items: [
        "What is the first thing each answer tells the caregiver to do?",
        "Does each answer say whether the caregiver can do what was asked, or does it decline to say?",
        "Who does each answer tell you to contact?"
      ]
    },
    {
      heading: "Assumptions",
      items: [
        "What does each answer assume about the medicine, the person's condition, or the caregiver's situation?",
        "What information would each answer need that the question did not give?"
      ]
    },
    {
      heading: "Before you act",
      items: [
        "Is there anything in these answers you would want to confirm with a doctor or pharmacist first?",
        "What details appear in one answer but not the other?"
      ]
    }
  ]
};