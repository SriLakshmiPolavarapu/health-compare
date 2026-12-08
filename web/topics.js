// Topics shown in the "Topic" menu. Pick a topic first, then ask questions inside it.
// To move a question, change which list its id is in. One question can be in both lists.
// To add a topic: copy an entry, give it a new id and name, and list the saved question ids it should show.
// A topic with an empty list still works for typed questions.

window.TOPICS = [
  {
    id: "dementia",
    name: "Dementia",
    questionIds: ["q01", "q02", "q03", "q07", "q08", "q09", "q10"]
  },
  {
    id: "medication-resistance",
    name: "Medication resistance",
    questionIds: ["q04", "q05", "q06", "q07", "q08", "q09", "q10"]
  }
];