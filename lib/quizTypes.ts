export type QuizQuestion = { id: string; text: string; options: string[]; correct: number; explanation?: string; reference?: string };
export type QuizSettings = { competitive: boolean; shuffleQuestions: boolean; shuffleOptions: boolean; allowBack: boolean; timerVisible: boolean; limitSeconds: number | null };
export type QuizPurpose = "entertainment" | "educational";
export type QuizDraft = { title: string; description: string; questions: QuizQuestion[]; settings: QuizSettings; purpose?: QuizPurpose };
export const defaultQuizSettings: QuizSettings = { competitive: true, shuffleQuestions: true, shuffleOptions: true, allowBack: false, timerVisible: false, limitSeconds: null };
export function emptyQuestion(): QuizQuestion { return { id: crypto.randomUUID(), text: "", options: ["", "", "", ""], correct: 0, explanation: "", reference: "" }; }
export function templateDraft(kind: string): QuizDraft {
  const count = kind === "quick" || kind === "practice" ? 5 : kind === "bible" ? 10 : 0;
  return { title: "", description: "", purpose: "entertainment", settings: {...defaultQuizSettings, competitive: kind !== "practice"}, questions: Array.from({length: count}, emptyQuestion) };
}
export function validateQuiz(draft: QuizDraft): string | null {
  if (draft.purpose && !["entertainment", "educational"].includes(draft.purpose)) return "Invalid quiz purpose.";
  if (!draft.title.trim() || draft.title.length > 160) return "Provide a title (up to 160 characters).";
  if (!draft.questions.length || draft.questions.length > 80) return "Add 1–80 questions.";
  if (draft.settings.limitSeconds !== null && (!Number.isInteger(draft.settings.limitSeconds) || draft.settings.limitSeconds < 30 || draft.settings.limitSeconds > 7200)) return "Time limit must be 30–7200 seconds.";
  for (const [i,q] of draft.questions.entries()) {
    if (!q.text.trim() || q.text.length > 1000) return `Question ${i+1} needs text (up to 1000 characters).`;
    if (q.options.length < 2 || q.options.length > 6 || q.options.some(x=>!x.trim() || x.length > 500)) return `Question ${i+1} needs 2–6 nonempty answers.`;
    if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= q.options.length) return `Question ${i+1} needs one correct answer.`;
  }
  return null;
}
export function quizText(language: string, en: string, ro: string): string { return language === "ro" ? ro : en; }
